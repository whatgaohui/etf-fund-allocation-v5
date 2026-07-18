import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET: 周度复盘数据
export async function GET(req: NextRequest) {
  const calculationId = req.nextUrl.searchParams.get('calculationId');

  // 获取最新计算（或指定计算）
  const calc = calculationId
    ? await db.calculation.findUnique({ where: { id: calculationId } })
    : await db.calculation.findFirst({
        where: { status: { in: ['confirmed', 'partially_executed', 'executed', 'reconciled'] } },
        orderBy: { createdAt: 'desc' },
      });

  if (!calc) {
    return NextResponse.json({
      ok: true,
      review: null,
      message: '尚无已确认的计算记录可用于复盘',
    });
  }

  const result = JSON.parse(calc.resultJson);
  const orders = await db.executionOrder.findMany({
    where: { calculationId: calc.id },
    include: { fills: true },
    orderBy: { createdAt: 'asc' },
  });

  // 计算计划 vs 实际差异
  const orderDiffs = orders.map((o) => {
    const totalFilledShares = o.fills.reduce((s, f) => s + f.shares, 0);
    const totalFilledAmount = o.fills.reduce((s, f) => s + f.amount, 0);
    const totalFee = o.fills.reduce((s, f) => s + f.fee, 0);
    const avgFillPrice = totalFilledShares > 0 ? Math.round(totalFilledAmount / totalFilledShares) : 0;

    return {
      orderId: o.id,
      etfCode: o.etfCode,
      etfName: o.etfName,
      side: o.side,
      bucket: o.bucket,
      mode: o.mode,
      status: o.status,
      planned: {
        amountCents: o.plannedAmount,
        shares: o.plannedShares,
        priceCents: o.plannedPrice,
      },
      actual: {
        amountCents: totalFilledAmount,
        shares: totalFilledShares,
        avgPriceCents: avgFillPrice,
        feeCents: totalFee,
        fillCount: o.fills.length,
      },
      diff: {
        amountDelta: totalFilledAmount - o.plannedAmount,
        sharesDelta: totalFilledShares - o.plannedShares,
        priceDelta: avgFillPrice - o.plannedPrice,
        executionRate: o.plannedShares > 0 ? totalFilledShares / o.plannedShares : 0,
      },
    };
  });

  // 汇总统计
  const totalPlannedBuy = orders
    .filter((o) => o.side === 'buy')
    .reduce((s, o) => s + o.plannedAmount, 0);
  const totalActualBuy = orders
    .filter((o) => o.side === 'buy')
    .reduce((s, o) => s + o.fills.reduce((sf, f) => sf + f.amount, 0), 0);
  const totalPlannedSell = orders
    .filter((o) => o.side === 'sell')
    .reduce((s, o) => s + o.plannedAmount, 0);
  const totalActualSell = orders
    .filter((o) => o.side === 'sell')
    .reduce((s, o) => s + o.fills.reduce((sf, f) => sf + f.amount, 0), 0);
  const totalFee = orders.reduce((s, o) => s + o.fills.reduce((sf, f) => sf + f.fee, 0), 0);

  const confirmedOrders = orders.filter((o) => o.status !== 'pending').length;
  const executedOrders = orders.filter((o) => o.status === 'executed').length;
  const cancelledOrders = orders.filter((o) => o.status === 'cancelled').length;
  const partiallyExecuted = orders.filter((o) => o.status === 'partially_executed').length;

  // 纪律执行率
  const disciplineRate = orders.length > 0 ? executedOrders / orders.length : 0;

  // 守恒状态
  const conservationOk = calc.conservationOk;

  // 审计追踪
  const auditLogs = await db.auditLog.findMany({
    where: {
      OR: [
        { entityType: 'calculation', entityId: calc.id },
        { entityType: 'execution_order', entityId: { in: orders.map((o) => o.id) } },
        { entityType: 'execution_fill', entityId: { in: orders.flatMap((o) => o.fills.map((f) => f.id)) } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  return NextResponse.json({
    ok: true,
    review: {
      calculationId: calc.id,
      weekKey: calc.weekKey,
      status: calc.status,
      traceId: calc.traceId,
      createdAt: calc.createdAt,
      conservationOk,
      blockReasons: calc.blockReasons ? JSON.parse(calc.blockReasons) : [],
      summary: {
        totalPlannedBuyCents: totalPlannedBuy,
        totalActualBuyCents: totalActualBuy,
        totalPlannedSellCents: totalPlannedSell,
        totalActualSellCents: totalActualSell,
        totalFeeCents: totalFee,
        buyExecutionRate: totalPlannedBuy > 0 ? totalActualBuy / totalPlannedBuy : 0,
        sellExecutionRate: totalPlannedSell > 0 ? totalActualSell / totalPlannedSell : 0,
        disciplineRate,
        confirmedOrders,
        executedOrders,
        cancelledOrders,
        partiallyExecuted,
        totalOrders: orders.length,
      },
      orderDiffs,
      eabCents: result.eabCents,
      totalHoldingsCents: result.totalHoldingsCents,
      totalCashCents: result.totalCashCents,
      auditTrail: auditLogs.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        traceId: a.traceId,
        createdAt: a.createdAt,
      })),
    },
  });
}
