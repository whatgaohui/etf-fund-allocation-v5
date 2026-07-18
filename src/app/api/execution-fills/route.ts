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

    const actualFee = fee ?? 0;

    const fill = await db.executionFill.create({
      data: {
        orderId,
        price,
        shares,
        amount,
        fee: actualFee,
        status,
        idempotencyKey: idemKey,
        memo,
      },
    });

    // 更新订单状态
    const allFills = await db.executionFill.findMany({ where: { orderId } });
    const totalFilledShares = allFills.reduce((s, f) => s + f.shares, 0);
    const totalFilledAmount = allFills.reduce((s, f) => s + f.amount, 0);
    let newStatus = 'executed';
    if (status === 'partial' || totalFilledShares < order.plannedShares) {
      newStatus = 'partially_executed';
    }
    if (status === 'cancelled') {
      newStatus = totalFilledShares > 0 ? 'partially_executed' : 'cancelled';
    }

    await db.executionOrder.update({ where: { id: orderId }, data: { status: newStatus } });

    // ===== 现金账本流水与账户余额更新 =====
    // 根据 bucket 决定资金来源
    if (order.side === 'buy') {
      if (order.bucket === 'basic' || order.bucket === 'enhanced') {
        // 外部资金买入：从 weekly_unallocated_cash 扣减，转入 manual_cash（已投资过渡）
        const unalloc = await db.cashAccount.findUnique({ where: { accountType: 'weekly_unallocated_cash' } });
        const manual = await db.cashAccount.findUnique({ where: { accountType: 'manual_cash' } });
        if (unalloc && manual) {
          await db.cashLedgerEntry.create({
            data: {
              debitAccountId: manual.id,
              creditAccountId: unalloc.id,
              amount: amount + actualFee,
              sourceEvent: 'fill',
              referenceId: fill.id,
              referenceType: 'execution_fill',
              memo: `${order.etfName} ${order.bucket === 'basic' ? '基础仓' : '增强仓'}买入 ${shares} 份 @ ${(price / 100).toFixed(3)}`,
            },
          });
          await db.cashAccount.update({
            where: { id: unalloc.id },
            data: { currentBalance: { decrement: amount + actualFee } },
          });
          await db.cashAccount.update({
            where: { id: manual.id },
            data: { currentBalance: { increment: amount } },
          });
        }
      } else if (order.bucket === 'release') {
        // 释放资金买入：从 qdii_suspense 或 rebalance_equity_reserve 扣减
        // 查找该 ETF 对应的挂起池
        const suspenseAccount = await db.cashAccount.findFirst({
          where: { assignedAsset: order.etfCode, accountType: { startsWith: 'qdii_suspense' } },
        });
        const reserveAccount = await db.cashAccount.findUnique({
          where: { accountType: 'rebalance_equity_reserve' },
        });
        const sourceAccount = suspenseAccount ?? reserveAccount;
        const manual = await db.cashAccount.findUnique({ where: { accountType: 'manual_cash' } });

        if (sourceAccount && manual) {
          await db.cashLedgerEntry.create({
            data: {
              debitAccountId: manual.id,
              creditAccountId: sourceAccount.id,
              amount: amount + actualFee,
              sourceEvent: 'fill',
              referenceId: fill.id,
              referenceType: 'execution_fill',
              memo: `${order.etfName} 释放资金买入 ${shares} 份 @ ${(price / 100).toFixed(3)}`,
            },
          });
          await db.cashAccount.update({
            where: { id: sourceAccount.id },
            data: { currentBalance: { decrement: amount + actualFee } },
          });
          await db.cashAccount.update({
            where: { id: manual.id },
            data: { currentBalance: { increment: amount } },
          });

          // 更新释放计划：余额扣减，剩余周数递减
          const releasePlan = await db.releasePlan.findFirst({
            where: { assignedAsset: order.etfCode, state: 'releasing' },
          });
          if (releasePlan) {
            const newBalance = releasePlan.balance - amount;
            const newWeeksRemaining = Math.max(0, releasePlan.weeksRemaining - 1);
            const newState = newBalance <= 0 ? 'completed' : 'releasing';
            await db.releasePlan.update({
              where: { id: releasePlan.id },
              data: {
                balance: Math.max(0, newBalance),
                weeksRemaining: newWeeksRemaining,
                state: newState,
                weeklyPlanned: newBalance > 0 && newWeeksRemaining > 0
                  ? Math.round(newBalance / newWeeksRemaining)
                  : 0,
              },
            });
          }
        }
      }
    } else if (order.side === 'sell') {
      // 再平衡卖出：持仓减少，资金进入 rebalance_equity_reserve
      const reserve = await db.cashAccount.findUnique({ where: { accountType: 'rebalance_equity_reserve' } });
      const manual = await db.cashAccount.findUnique({ where: { accountType: 'manual_cash' } });
      if (reserve && manual) {
        await db.cashLedgerEntry.create({
          data: {
            debitAccountId: reserve.id,
            creditAccountId: manual.id,
            amount: amount - actualFee,
            sourceEvent: 'fill',
            referenceId: fill.id,
            referenceType: 'execution_fill',
            memo: `${order.etfName} 再平衡卖出 ${shares} 份 @ ${(price / 100).toFixed(3)}`,
          },
        });
        await db.cashAccount.update({
          where: { id: reserve.id },
          data: { currentBalance: { increment: amount - actualFee } },
        });
        // manual_cash 作为"持仓变现"过渡账户，贷方减少
        await db.cashAccount.update({
          where: { id: manual.id },
          data: { currentBalance: { decrement: 0 } }, // 不实际扣减，仅做账平衡
        });
      }
    }

    // 更新持仓
    const holding = await db.holding.findFirst({ where: { etfCode: order.etfCode } });
    if (holding) {
      const newShares = order.side === 'buy' ? holding.shares + shares : holding.shares - shares;
      const newMarketValue = newShares * price;
      const newCost = order.side === 'buy'
        ? holding.costPriceCents // 简化：成本价不变
        : holding.costPriceCents;
      await db.holding.update({
        where: { id: holding.id },
        data: {
          shares: newShares,
          marketValueCents: newMarketValue,
          costPriceCents: newCost,
          confirmedAt: new Date(),
        },
      });
    } else if (order.side === 'buy') {
      // 新建持仓记录
      await db.holding.create({
        data: {
          etfCode: order.etfCode,
          shares,
          costPriceCents: price,
          marketValueCents: shares * price,
          source: 'fill',
          confirmedAt: new Date(),
        },
      });
    }

    // 检查是否所有订单都已成交，更新计算状态为 reconciled
    const siblingOrders = await db.executionOrder.findMany({
      where: { calculationId: order.calculationId },
    });
    const allExecutedOrCancelled = siblingOrders.every(
      (o) => o.status === 'executed' || o.status === 'cancelled' || o.id === orderId && newStatus === 'executed'
    );
    if (allExecutedOrCancelled) {
      await db.calculation.update({
        where: { id: order.calculationId },
        data: { status: 'reconciled' },
      });
    }

    await db.auditLog.create({
      data: {
        action: 'fill_record',
        entityType: 'execution_fill',
        entityId: fill.id,
        payloadJson: JSON.stringify({
          orderId,
          etfCode: order.etfCode,
          side: order.side,
          bucket: order.bucket,
          price,
          shares,
          amount,
          fee: actualFee,
          orderStatus: newStatus,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      fillId: fill.id,
      orderStatus: newStatus,
      totalFilledShares,
      totalFilledAmount,
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('Fill error:', error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// GET: 查询成交记录
export async function GET(req: NextRequest) {
  const orderId = req.nextUrl.searchParams.get('orderId');
  const fills = await db.executionFill.findMany({
    where: orderId ? { orderId } : undefined,
    orderBy: { executedAt: 'desc' },
    take: 50,
    include: { order: true },
  });

  return NextResponse.json({
    fills: fills.map((f) => ({
      id: f.id,
      orderId: f.orderId,
      etfCode: f.order.etfCode,
      etfName: f.order.etfName,
      side: f.order.side,
      bucket: f.order.bucket,
      price: f.price,
      shares: f.shares,
      amount: f.amount,
      fee: f.fee,
      status: f.status,
      memo: f.memo,
      executedAt: f.executedAt,
    })),
  });
}
