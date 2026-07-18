import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { seedDatabase } from '@/lib/seed';
import { V5_DEFAULT_STRATEGY, DEFAULT_ETFS } from '@/lib/v5/constants';

export const dynamic = 'force-dynamic';

export async function GET() {
  // 自动播种
  try {
    await seedDatabase();
  } catch {
    // 忽略播种错误（可能已存在）
  }

  const [etfs, holdings, marketDataRows, technicalRows, cashAccounts, releasePlans, latestCalc, strategyVersion, dataJobs, auditLogs] = await Promise.all([
    db.etf.findMany({ orderBy: { code: 'asc' } }),
    db.holding.findMany(),
    db.marketData.findMany({ orderBy: { asOf: 'desc' } }),
    db.technicalState.findMany({ orderBy: { createdAt: 'desc' } }),
    db.cashAccount.findMany({ orderBy: { accountType: 'asc' } }),
    db.releasePlan.findMany({ include: { account: true } }),
    db.calculation.findFirst({ orderBy: { createdAt: 'desc' } }),
    db.strategyVersion.findFirst({ where: { status: 'active' } }),
    db.dataJob.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
    db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);

  // 去重取最新
  const latestMarket = new Map<string, typeof marketDataRows[number]>();
  for (const md of marketDataRows) {
    if (!latestMarket.has(md.etfCode)) latestMarket.set(md.etfCode, md);
  }
  const latestTech = new Map<string, typeof technicalRows[number]>();
  for (const t of technicalRows) {
    if (!latestTech.has(t.etfCode)) latestTech.set(t.etfCode, t);
  }

  // 构建合并视图
  const etfView = DEFAULT_ETFS.map((etf) => {
    const holding = holdings.find((h) => h.etfCode === etf.code);
    const md = latestMarket.get(etf.code);
    const tech = latestTech.get(etf.code);
    return {
      code: etf.code,
      name: etf.name,
      category: etf.category,
      isQdii: etf.isQdii,
      underlyingIndex: etf.underlyingIndex,
      lotSize: etf.lotSize,
      targetRatio: etf.targetRatio,
      valuationMethod: etf.valuationMethod,
      holding: holding ? {
        shares: holding.shares,
        costPriceCents: holding.costPriceCents,
        marketValueCents: holding.marketValueCents,
        source: holding.source,
        confirmedAt: holding.confirmedAt,
      } : null,
      market: md ? {
        priceCents: md.priceCents,
        prevCloseCents: md.prevCloseCents,
        changePct: md.changePct,
        peTtm: md.peTtm,
        pb: md.pb,
        dividendYield: md.dividendYield,
        premiumPct: md.premiumPct,
        navPremiumPct: md.navPremiumPct,
        valuationPct: md.valuationPct,
        asOf: md.asOf,
        qualityStatus: md.qualityStatus,
        qualityReason: md.qualityReason,
        source: md.source,
      } : null,
      technical: tech ? {
        finalClassification: tech.finalClassification,
        coefficient: tech.coefficient,
        executionMode: tech.executionMode,
        weeklyAtomic: tech.weeklyAtomic,
        dailyAtomic: tech.dailyAtomic,
        weekKey: tech.weekKey,
      } : null,
    };
  });

  // 解析最新计算结果
  let latestResult = null;
  let latestOrders = null;
  if (latestCalc) {
    try {
      const parsed = JSON.parse(latestCalc.resultJson);
      latestResult = parsed;
    } catch {
      // ignore
    }
    const orders = await db.executionOrder.findMany({
      where: { calculationId: latestCalc.id },
      include: { fills: true },
      orderBy: { createdAt: 'asc' },
    });
    latestOrders = orders;
  }

  return NextResponse.json({
    strategy: strategyVersion ? {
      id: strategyVersion.id,
      version: strategyVersion.version,
      status: strategyVersion.status,
      effectiveAt: strategyVersion.effectiveAt,
      parameters: V5_DEFAULT_STRATEGY,
    } : null,
    etfs: etfView,
    cashAccounts: cashAccounts.map((a) => ({
      id: a.id,
      accountType: a.accountType,
      accountName: a.accountName,
      assignedAsset: a.assignedAsset,
      openingBalance: a.openingBalance,
      currentBalance: a.currentBalance,
      status: a.status,
      description: a.description,
    })),
    releasePlans: releasePlans.map((p) => ({
      id: p.id,
      planType: p.planType,
      accountType: p.account.accountType,
      accountName: p.account.accountName,
      assignedAsset: p.assignedAsset,
      state: p.state,
      weeksTotal: p.weeksTotal,
      weeksRemaining: p.weeksRemaining,
      balanceCents: p.balance,
      weeklyPlannedCents: p.weeklyPlanned,
      consecutiveSuspendWeeks: p.consecutiveSuspendWeeks,
    })),
    latestCalculation: latestCalc ? {
      id: latestCalc.id,
      weekKey: latestCalc.weekKey,
      status: latestCalc.status,
      conservationOk: latestCalc.conservationOk,
      blockReasons: latestCalc.blockReasons ? JSON.parse(latestCalc.blockReasons) : [],
      traceId: latestCalc.traceId,
      createdAt: latestCalc.createdAt,
      result: latestResult,
      orders: latestOrders,
    } : null,
    dataJobs: dataJobs.map((j) => ({
      id: j.id,
      jobType: j.jobType,
      status: j.status,
      stepsTotal: j.stepsTotal,
      stepsDone: j.stepsDone,
      stepsFailed: j.stepsFailed,
      durationMs: j.durationMs,
      traceId: j.traceId,
      error: j.error,
      createdAt: j.createdAt,
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      traceId: a.traceId,
      actor: a.actor,
      createdAt: a.createdAt,
    })),
  });
}
