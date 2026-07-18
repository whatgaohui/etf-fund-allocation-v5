import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { runV5Engine, computeRebalance } from '@/lib/v5/engine';
import { V5_DEFAULT_STRATEGY } from '@/lib/v5/constants';
import { DEFAULT_ETFS } from '@/lib/v5/constants';
import type { HoldingInput, MarketDataInput, TechnicalInput, CashAccountState } from '@/lib/v5/types';

export const dynamic = 'force-dynamic';

// GET: 获取所有计算历史
export async function GET() {
  const calcs = await db.calculation.findMany({
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return NextResponse.json({
    calculations: calcs.map((c) => ({
      id: c.id,
      weekKey: c.weekKey,
      status: c.status,
      strategyVersionId: c.strategyVersionId,
      conservationOk: c.conservationOk,
      blockReasons: c.blockReasons ? JSON.parse(c.blockReasons) : [],
      traceId: c.traceId,
      createdAt: c.createdAt,
    })),
  });
}

// POST: 运行 V5 计算
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const weeklyContributionCents = body.weeklyContributionCents as number | undefined;

    // 获取 active 策略版本
    const strategyVersion = await db.strategyVersion.findFirst({ where: { status: 'active' } });
    if (!strategyVersion) {
      return NextResponse.json({ ok: false, error: '没有激活的策略版本' }, { status: 400 });
    }

    // 从数据库获取最新数据
    const [holdings, marketDataRows, technicalRows, cashAccounts, releasePlans] = await Promise.all([
      db.holding.findMany(),
      db.marketData.findMany({ orderBy: { asOf: 'desc' } }),
      db.technicalState.findMany({ orderBy: { createdAt: 'desc' } }),
      db.cashAccount.findMany(),
      db.releasePlan.findMany(),
    ]);

    // 去重：每个 ETF 只取最新行情和技术状态
    const latestMarket = new Map<string, typeof marketDataRows[number]>();
    for (const md of marketDataRows) {
      if (!latestMarket.has(md.etfCode)) latestMarket.set(md.etfCode, md);
    }
    const latestTech = new Map<string, typeof technicalRows[number]>();
    for (const t of technicalRows) {
      if (!latestTech.has(t.etfCode)) latestTech.set(t.etfCode, t);
    }

    // 转换为引擎输入
    const holdingInputs: HoldingInput[] = holdings.map((h) => ({
      etfCode: h.etfCode,
      shares: h.shares,
      costPriceCents: h.costPriceCents,
      marketValueCents: h.marketValueCents,
    }));

    const marketInputs: MarketDataInput[] = Array.from(latestMarket.values()).map((md) => ({
      etfCode: md.etfCode,
      priceCents: md.priceCents,
      prevCloseCents: md.prevCloseCents,
      changePct: md.changePct,
      peTtm: md.peTtm ?? undefined,
      pb: md.pb ?? undefined,
      dividendYield: md.dividendYield ?? undefined,
      premiumPct: md.premiumPct ?? undefined,
      navPremiumPct: md.navPremiumPct ?? undefined,
      valuationPct: md.valuationPct ?? undefined,
      valuationMethod: (md.valuationMethod ?? undefined) as MarketDataInput['valuationMethod'],
      asOf: md.asOf.toISOString(),
      qualityStatus: md.qualityStatus as MarketDataInput['qualityStatus'],
      qualityReason: md.qualityReason ?? undefined,
      source: md.source,
    }));

    const techInputs: TechnicalInput[] = Array.from(latestTech.values()).map((t) => ({
      etfCode: t.etfCode,
      finalClassification: (t.finalClassification ?? 'unavailable') as TechnicalInput['finalClassification'],
      coefficient: t.coefficient,
      executionMode: (t.executionMode ?? 'immediate') as TechnicalInput['executionMode'],
      weeklyAtomic: t.weeklyAtomic ?? undefined,
      dailyAtomic: t.dailyAtomic ?? undefined,
    }));

    const cashAccountStates: CashAccountState[] = cashAccounts.map((a) => ({
      accountType: a.accountType as CashAccountState['accountType'],
      accountName: a.accountName,
      assignedAsset: a.assignedAsset ?? undefined,
      openingBalance: a.openingBalance,
      currentBalance: a.currentBalance,
    }));

    // 运行引擎
    const result = runV5Engine({
      strategy: V5_DEFAULT_STRATEGY,
      holdings: holdingInputs,
      marketData: marketInputs,
      technicals: techInputs,
      cashAccounts: cashAccountStates,
      releasePlans: releasePlans.map((rp) => ({
        planType: rp.planType as 'qdii_release' | 'rebalance_release',
        accountType: cashAccounts.find((a) => a.id === rp.accountId)?.accountType as CashAccountState['accountType'],
        assignedAsset: rp.assignedAsset ?? '',
        state: rp.state as 'idle' | 'releasing' | 'paused' | 'completed',
        weeksTotal: rp.weeksTotal,
        weeksRemaining: rp.weeksRemaining,
        balanceCents: rp.balance,
      })),
      weeklyContributionCents,
    });

    // 计算再平衡
    const rebalance = computeRebalance(V5_DEFAULT_STRATEGY, holdingInputs, marketInputs, result.eabCents);

    // 保存计算结果
    const weekKey = result.weekKey;
    const calculation = await db.calculation.create({
      data: {
        strategyVersionId: strategyVersion.id,
        weekKey,
        status: result.blockReasons.length > 0 ? 'blocked' : 'ready_for_review',
        resultJson: JSON.stringify({ ...result, rebalance }),
        auditJson: JSON.stringify(result.audit),
        conservationOk: result.conservation.totalConservationOk && result.conservation.perAccountOk,
        blockReasons: JSON.stringify(result.blockReasons),
      },
    });

    // 创建执行订单
    for (const order of result.orders) {
      const etf = DEFAULT_ETFS.find((e) => e.code === order.etfCode);
      await db.executionOrder.create({
        data: {
          calculationId: calculation.id,
          etfCode: order.etfCode,
          etfName: order.etfName,
          side: order.side,
          plannedAmount: order.plannedAmountCents,
          plannedShares: order.plannedShares,
          plannedPrice: order.plannedPriceCents,
          bucket: order.bucket,
          mode: order.mode,
          status: 'pending',
          idempotencyKey: `${calculation.id}-${order.etfCode}-${order.bucket}`,
          plannedDate: new Date(),
          expiresAt: new Date(Date.now() + V5_DEFAULT_STRATEGY.orderExpiryDays * 86400000),
        },
      });
    }

    // 创建再平衡卖出订单
    for (const rb of rebalance) {
      const etf = DEFAULT_ETFS.find((e) => e.code === rb.etfCode);
      const md = marketInputs.find((m) => m.etfCode === rb.etfCode);
      await db.executionOrder.create({
        data: {
          calculationId: calculation.id,
          etfCode: rb.etfCode,
          etfName: rb.etfName,
          side: 'sell',
          plannedAmount: rb.sellAmountCents,
          plannedShares: etf && md ? Math.floor(rb.sellAmountCents / (md.priceCents * etf.lotSize)) * etf.lotSize : 0,
          plannedPrice: md?.priceCents ?? 0,
          bucket: 'rebalance',
          mode: 'immediate',
          status: 'pending',
          idempotencyKey: `${calculation.id}-${rb.etfCode}-rebalance`,
          plannedDate: new Date(),
          expiresAt: new Date(Date.now() + V5_DEFAULT_STRATEGY.orderExpiryDays * 86400000),
        },
      });
    }

    // 记录审计日志
    await db.auditLog.create({
      data: {
        action: 'calculation_run',
        entityType: 'calculation',
        entityId: calculation.id,
        traceId: result.audit.traceId,
        payloadJson: JSON.stringify({ weekKey, blockReasons: result.blockReasons, orders: result.orders.length }),
      },
    });

    return NextResponse.json({
      ok: true,
      calculationId: calculation.id,
      status: calculation.status,
      result: { ...result, rebalance },
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('Calculation error:', error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
