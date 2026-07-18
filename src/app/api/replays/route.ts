import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { runV5Engine, computeRebalance } from '@/lib/v5/engine';
import { V5_DEFAULT_STRATEGY } from '@/lib/v5/constants';
import type { HoldingInput, MarketDataInput, TechnicalInput, CashAccountState } from '@/lib/v5/types';

export const dynamic = 'force-dynamic';

// GET: 获取回放历史
export async function GET() {
  const replays = await db.replayRun.findMany({
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return NextResponse.json({
    replays: replays.map((r) => ({
      id: r.id,
      sourceCalculationId: r.sourceCalculationId,
      strategyVersionId: r.strategyVersionId,
      resultJson: JSON.parse(r.resultJson),
      diffJson: r.diffJson ? JSON.parse(r.diffJson) : null,
      createdAt: r.createdAt,
    })),
  });
}

// POST: 运行历史回放
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sourceCalculationId, strategyVersionId, customParameters } = body as {
      sourceCalculationId: string;
      strategyVersionId?: string;
      customParameters?: any;
    };

    if (!sourceCalculationId) {
      return NextResponse.json({ ok: false, error: '缺少 sourceCalculationId' }, { status: 400 });
    }

    // 获取源计算
    const sourceCalc = await db.calculation.findUnique({
      where: { id: sourceCalculationId },
    });
    if (!sourceCalc) {
      return NextResponse.json({ ok: false, error: '源计算不存在' }, { status: 404 });
    }

    const sourceResult = JSON.parse(sourceCalc.resultJson);

    // 获取策略版本（默认使用当前 active，或指定版本）
    let strategyParams = V5_DEFAULT_STRATEGY;
    if (strategyVersionId) {
      const sv = await db.strategyVersion.findUnique({ where: { id: strategyVersionId } });
      if (sv) {
        strategyParams = { ...JSON.parse(sv.parameters), ...customParameters };
      }
    } else if (customParameters) {
      strategyParams = { ...strategyParams, ...customParameters };
    }

    // 使用源计算的输入重新计算（不写入真实账本）
    // 从源结果中提取输入快照
    const holdings: HoldingInput[] = [];
    const dbHoldings = await db.holding.findMany();
    for (const h of dbHoldings) {
      holdings.push({
        etfCode: h.etfCode,
        shares: h.shares,
        costPriceCents: h.costPriceCents,
        marketValueCents: h.marketValueCents,
      });
    }

    const dbMarket = await db.marketData.findMany({ orderBy: { asOf: 'desc' } });
    const latestMarket = new Map<string, typeof dbMarket[number]>();
    for (const md of dbMarket) {
      if (!latestMarket.has(md.etfCode)) latestMarket.set(md.etfCode, md);
    }
    const marketData: MarketDataInput[] = Array.from(latestMarket.values()).map((md) => ({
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

    const dbTech = await db.technicalState.findMany({ orderBy: { createdAt: 'desc' } });
    const latestTech = new Map<string, typeof dbTech[number]>();
    for (const t of dbTech) {
      if (!latestTech.has(t.etfCode)) latestTech.set(t.etfCode, t);
    }
    const technicals: TechnicalInput[] = Array.from(latestTech.values()).map((t) => ({
      etfCode: t.etfCode,
      finalClassification: (t.finalClassification ?? 'unavailable') as TechnicalInput['finalClassification'],
      coefficient: t.coefficient,
      executionMode: (t.executionMode ?? 'immediate') as TechnicalInput['executionMode'],
      weeklyAtomic: t.weeklyAtomic ?? undefined,
      dailyAtomic: t.dailyAtomic ?? undefined,
    }));

    const dbCash = await db.cashAccount.findMany();
    const cashAccounts: CashAccountState[] = dbCash.map((a) => ({
      accountType: a.accountType as CashAccountState['accountType'],
      accountName: a.accountName,
      assignedAsset: a.assignedAsset ?? undefined,
      openingBalance: a.openingBalance,
      currentBalance: a.currentBalance,
    }));

    const dbPlans = await db.releasePlan.findMany({ include: { account: true } });
    const releasePlans = dbPlans.map((rp) => ({
      planType: rp.planType as 'qdii_release' | 'rebalance_release',
      accountType: rp.account.accountType as CashAccountState['accountType'],
      assignedAsset: rp.assignedAsset ?? '',
      state: rp.state as 'idle' | 'releasing' | 'paused' | 'completed',
      weeksTotal: rp.weeksTotal,
      weeksRemaining: rp.weeksRemaining,
      balanceCents: rp.balance,
    }));

    // 运行回放计算
    const replayResult = runV5Engine({
      strategy: strategyParams,
      holdings,
      marketData,
      technicals,
      cashAccounts,
      releasePlans,
      weeklyContributionCents: sourceResult.eabCents - sourceResult.totalHoldingsCents - (sourceResult.cashAccounts?.reduce((s: number, a: any) => s + a.currentBalance, 0) ?? 0),
    });

    const replayRebalance = computeRebalance(strategyParams, holdings, marketData, replayResult.eabCents);

    // 计算差异
    const diff = computeDiff(sourceResult, { ...replayResult, rebalance: replayRebalance });

    // 保存回放记录（不写入真实账本）
    const strategyVersion = await db.strategyVersion.findFirst({ where: { status: 'active' } });
    const replay = await db.replayRun.create({
      data: {
        sourceCalculationId,
        strategyVersionId: strategyVersionId ?? strategyVersion?.id ?? '',
        resultJson: JSON.stringify({ ...replayResult, rebalance: replayRebalance }),
        diffJson: JSON.stringify(diff),
      },
    });

    return NextResponse.json({
      ok: true,
      replayId: replay.id,
      sourceResult,
      replayResult: { ...replayResult, rebalance: replayRebalance },
      diff,
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('Replay error:', error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

function computeDiff(source: any, replay: any) {
  const diffs: any[] = [];

  // EAB 差异
  if (source.eabCents !== replay.eabCents) {
    diffs.push({
      field: 'eabCents',
      source: source.eabCents,
      replay: replay.eabCents,
      delta: replay.eabCents - source.eabCents,
    });
  }

  // 逐 ETF 差异
  for (const srcPer of source.perEtf || []) {
    const repPer = (replay.perEtf || []).find((p: any) => p.etfCode === srcPer.etfCode);
    if (repPer) {
      const fields = ['basicAmountCents', 'enhancedAmountCents', 'releaseAmountCents', 'suspendedCents', 'totalBuyCents'];
      for (const f of fields) {
        if (srcPer[f] !== repPer[f]) {
          diffs.push({
            field: `${srcPer.etfCode}.${f}`,
            source: srcPer[f],
            replay: repPer[f],
            delta: repPer[f] - srcPer[f],
          });
        }
      }
      if (srcPer.riskLevel !== repPer.riskLevel) {
        diffs.push({
          field: `${srcPer.etfCode}.riskLevel`,
          source: srcPer.riskLevel,
          replay: repPer.riskLevel,
        });
      }
    }
  }

  // 守恒差异
  if (source.conservation?.totalConservationOk !== replay.conservation?.totalConservationOk) {
    diffs.push({
      field: 'conservation.totalConservationOk',
      source: source.conservation?.totalConservationOk,
      replay: replay.conservation?.totalConservationOk,
    });
  }

  // 再平衡差异
  const srcReb = (source.rebalance || []).map((r: any) => r.etfCode).sort().join(',');
  const repReb = (replay.rebalance || []).map((r: any) => r.etfCode).sort().join(',');
  if (srcReb !== repReb) {
    diffs.push({
      field: 'rebalance.etfCodes',
      source: srcReb,
      replay: repReb,
    });
  }

  return {
    totalDiffs: diffs.length,
    diffs,
    summary: {
      eabChanged: source.eabCents !== replay.eabCents,
      ordersChanged: JSON.stringify(source.orders || []) !== JSON.stringify(replay.orders || []),
      conservationChanged: source.conservation?.totalConservationOk !== replay.conservation?.totalConservationOk,
      rebalanceChanged: srcReb !== repReb,
    },
  };
}
