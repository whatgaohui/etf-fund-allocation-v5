import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { v4 as uuid } from 'uuid';

export const dynamic = 'force-dynamic';

// POST: 回填成交
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, price, shares, amount, fee, status = 'filled', memo, idempotencyKey } = body as {
      orderId: string;
      price: number;
      shares: number;
      amount: number;
      fee?: number;
      status?: string;
      memo?: string;
      idempotencyKey?: string;
    };

    if (!orderId || price == null || shares == null || amount == null) {
      return NextResponse.json({ ok: false, error: '缺少必要参数' }, { status: 400 });
    }

    const order = await db.executionOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      return NextResponse.json({ ok: false, error: '订单不存在' }, { status: 404 });
    }

    // 状态机校验：只有 confirmed 状态才能回填成交
    if (order.status !== 'confirmed' && order.status !== 'partially_executed') {
      return NextResponse.json({ ok: false, error: `订单状态 ${order.status} 不允许回填成交，需先确认` }, { status: 400 });
    }

    // 幂等校验
    const idemKey = idempotencyKey || `fill-${orderId}-${uuid()}`;
    const existing = await db.executionFill.findUnique({ where: { idempotencyKey: idemKey } });
    if (existing) {
      return NextResponse.json({ ok: false, error: '幂等键已存在，重复提交被拒绝', existingFillId: existing.id }, { status: 409 });
    }

    const fill = await db.executionFill.create({
      data: {
        orderId,
        price,
        shares,
        amount,
        fee: fee ?? 0,
        status,
        idempotencyKey: idemKey,
        memo,
      },
    });

    // 更新订单状态
    const allFills = await db.executionFill.findMany({ where: { orderId } });
    const totalFilled = allFills.reduce((s, f) => s + f.shares, 0);
    let newStatus = 'executed';
    if (status === 'partial' || totalFilled < order.plannedShares) {
      newStatus = 'partially_executed';
    }
    if (status === 'cancelled') {
      newStatus = totalFilled > 0 ? 'partially_executed' : 'cancelled';
    }

    await db.executionOrder.update({ where: { id: orderId }, data: { status: newStatus } });

    // 创建账本流水：买入 -> weekly_unallocated_cash 减少；卖出 -> rebalance_equity_reserve 增加
    const calc = await db.calculation.findUnique({ where: { id: order.calculationId } });
    if (order.side === 'buy') {
      const unalloc = await db.cashAccount.findUnique({ where: { accountType: 'weekly_unallocated_cash' } });
      const manual = await db.cashAccount.findUnique({ where: { accountType: 'manual_cash' } });
      if (unalloc && manual) {
        await db.cashLedgerEntry.create({
          data: {
            debitAccountId: manual.id,
            creditAccountId: unalloc.id,
            amount: amount + (fee ?? 0),
            sourceEvent: 'fill',
            referenceId: fill.id,
            referenceType: 'execution_fill',
            memo: `${order.etfName} 买入成交 ${shares} 份`,
          },
        });
        await db.cashAccount.update({ where: { id: unalloc.id }, data: { currentBalance: unalloc.currentBalance - amount - (fee ?? 0) } });
        await db.cashAccount.update({ where: { id: manual.id }, data: { currentBalance: manual.currentBalance + amount } });
      }
    } else if (order.side === 'sell') {
      const reserve = await db.cashAccount.findUnique({ where: { accountType: 'rebalance_equity_reserve' } });
      const manual = await db.cashAccount.findUnique({ where: { accountType: 'manual_cash' } });
      if (reserve && manual) {
        await db.cashLedgerEntry.create({
          data: {
            debitAccountId: reserve.id,
            creditAccountId: manual.id,
            amount: amount - (fee ?? 0),
            sourceEvent: 'fill',
            referenceId: fill.id,
            referenceType: 'execution_fill',
            memo: `${order.etfName} 再平衡卖出成交 ${shares} 份`,
          },
        });
        await db.cashAccount.update({ where: { id: reserve.id }, data: { currentBalance: reserve.currentBalance + amount - (fee ?? 0) } });
      }
    }

    // 更新持仓
    const holding = await db.holding.findFirst({ where: { etfCode: order.etfCode } });
    if (holding) {
      const newShares = order.side === 'buy' ? holding.shares + shares : holding.shares - shares;
      const newMarketValue = newShares * price;
      await db.holding.update({ where: { id: holding.id }, data: { shares: newShares, marketValueCents: newMarketValue, confirmedAt: new Date() } });
    }

    await db.auditLog.create({
      data: {
        action: 'fill_record',
        entityType: 'execution_fill',
        entityId: fill.id,
        payloadJson: JSON.stringify({ orderId, price, shares, amount, fee }),
      },
    });

    return NextResponse.json({ ok: true, fillId: fill.id, orderStatus: newStatus });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
