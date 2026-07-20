import { db } from '@/lib/db';
import { V5_DEFAULT_STRATEGY, DEFAULT_ETFS, CASH_ACCOUNT_DEFS } from '@/lib/v5/constants';
import { fetchCompleteMarketData, fetchKLine } from '@/lib/v5/market-data';
import { calculateTechnicalIndicators } from '@/lib/v5/technical';
import { getWeekKey } from '@/lib/v5/engine';
import type { CashAccountState } from '@/lib/v5/types';

// 持仓配置（用户实际持仓，非模拟行情）
// 这些是用户的真实持仓份额和成本价，需要用户根据实际情况调整
export const SEED_HOLDINGS = [
  { etfCode: '510300', shares: 12000, costPriceCents: 41200 },  // 沪深300
  { etfCode: '510500', shares: 8000, costPriceCents: 62100 },   // 中证500
  { etfCode: '510880', shares: 15000, costPriceCents: 28500 },  // 红利
  { etfCode: '588000', shares: 6000, costPriceCents: 102500 },  // 科创50
  { etfCode: '513100', shares: 4000, costPriceCents: 158000 },  // 纳指100
  { etfCode: '513500', shares: 3500, costPriceCents: 142000 },  // 标普500
];

// 现金账户初始余额（用户实际资金，非模拟）
export const SEED_CASH_ACCOUNTS: CashAccountState[] = [
  { accountType: 'daily_cash', accountName: '日常现金', openingBalance: 500000, currentBalance: 500000 },
  { accountType: 'weekly_unallocated_cash', accountName: '普通未分配现金', openingBalance: 320000, currentBalance: 320000 },
  { accountType: 'rebalance_equity_reserve', accountName: '再平衡权益备用金', openingBalance: 0, currentBalance: 0 },
  { accountType: 'qdii_suspense_1', accountName: 'QDII挂起池-纳指100', assignedAsset: '513100', openingBalance: 450000, currentBalance: 450000 },
  { accountType: 'qdii_suspense_2', accountName: 'QDII挂起池-标普500', assignedAsset: '513500', openingBalance: 0, currentBalance: 0 },
  { accountType: 'manual_cash', accountName: '手工现金', openingBalance: 0, currentBalance: 0 },
  { accountType: 'weekly_contribution_committed', accountName: '本周承诺注资', openingBalance: 500000, currentBalance: 500000 },
];

// 释放计划（用户实际挂起池状态）
export const SEED_RELEASE_PLANS = [
  {
    planType: 'qdii_release' as const,
    accountType: 'qdii_suspense_1' as const,
    assignedAsset: '513100',
    state: 'releasing' as const,
    weeksTotal: 8,
    weeksRemaining: 5,
    balanceCents: 450000,
  },
];

export async function seedDatabase() {
  // 1. 创建策略版本
  const existingVersion = await db.strategyVersion.findFirst({ where: { version: 'V5.0' } });
  if (!existingVersion) {
    await db.strategyVersion.create({
      data: {
        version: 'V5.0',
        status: 'active',
        parameters: JSON.stringify(V5_DEFAULT_STRATEGY),
        docRef: 'ETF定投助手投资策略说明书 V5.0',
        effectiveAt: new Date(),
        confirmedBy: 'owner',
        createReason: 'V5.0 初始策略版本',
      },
    });
  }

  // 2. 创建 ETF 配置
  for (const etf of DEFAULT_ETFS) {
    const existing = await db.etf.findUnique({ where: { code: etf.code } });
    if (!existing) {
      await db.etf.create({
        data: {
          code: etf.code,
          name: etf.name,
          category: etf.category,
          market: etf.market,
          isQdii: etf.isQdii,
          underlyingIndex: etf.underlyingIndex,
          lotSize: etf.lotSize,
        },
      });
    }
  }

  // 3. 创建现金账户
  for (const acc of CASH_ACCOUNT_DEFS) {
    const existing = await db.cashAccount.findUnique({ where: { accountType: acc.accountType } });
    if (!existing) {
      const seed = SEED_CASH_ACCOUNTS.find((s) => s.accountType === acc.accountType);
      await db.cashAccount.create({
        data: {
          accountType: acc.accountType,
          accountName: acc.accountName,
          assignedAsset: 'assignedAsset' in acc ? acc.assignedAsset : seed?.assignedAsset,
          openingBalance: seed?.openingBalance ?? 0,
          currentBalance: seed?.currentBalance ?? 0,
          status: 'active',
          description: acc.description,
        },
      });
    }
  }

  // 4. 创建持仓（用户真实持仓配置）
  for (const h of SEED_HOLDINGS) {
    const existing = await db.holding.findFirst({ where: { etfCode: h.etfCode } });
    if (!existing) {
      // 市值暂时用成本价计算，后续数据刷新时更新为真实价格
      await db.holding.create({
        data: {
          etfCode: h.etfCode,
          shares: h.shares,
          costPriceCents: h.costPriceCents,
          marketValueCents: h.costPriceCents * h.shares,
          source: 'manual',
          confirmedAt: new Date(),
        },
      });
    }
  }

  // 5. 获取真实行情数据（如果数据库中无数据）
  const existingMarketCount = await db.marketData.count();
  if (existingMarketCount === 0) {
    for (const etf of DEFAULT_ETFS) {
      try {
        const marketData = await fetchCompleteMarketData(etf.code);
        if (marketData) {
          await db.marketData.create({
            data: {
              etfCode: marketData.etfCode,
              priceCents: marketData.priceCents,
              prevCloseCents: marketData.prevCloseCents,
              changePct: marketData.changePct,
              peTtm: marketData.peTtm,
              pb: marketData.pb,
              dividendYield: marketData.dividendYield,
              premiumPct: marketData.premiumPct,
              navPremiumPct: marketData.navPremiumPct,
              valuationPct: marketData.valuationPct,
              valuationMethod: marketData.valuationMethod,
              asOf: new Date(marketData.asOf),
              qualityStatus: marketData.qualityStatus,
              qualityReason: marketData.qualityReason,
              source: marketData.source,
            },
          });

          // 同时更新持仓市值为真实价格
          const holding = await db.holding.findFirst({ where: { etfCode: etf.code } });
          if (holding) {
            await db.holding.update({
              where: { id: holding.id },
              data: {
                marketValueCents: holding.shares * marketData.priceCents,
              },
            });
          }
        }
      } catch (e) {
        console.error(`Failed to fetch market data for ${etf.code}:`, e);
      }
    }
  }

  // 6. 计算并保存技术指标（使用真实 K 线）
  const weekKey = getWeekKey();
  const existingTechCount = await db.technicalState.count({ where: { weekKey } });
  if (existingTechCount === 0) {
    for (const etf of DEFAULT_ETFS) {
      try {
        const kline = await fetchKLine(etf.code, 'daily', 250);
        if (kline.length < 60) continue;

        const closes = kline.map((k) => k.close);
        const dates = kline.map((k) => k.date);
        const currentPrice = closes[closes.length - 1];

        const indicators = calculateTechnicalIndicators(closes, dates, currentPrice);
        if (!indicators) continue;

        await db.technicalState.create({
          data: {
            etfCode: etf.code,
            weekKey,
            macdDaily: indicators.macdDaily.macd,
            macdSignalDaily: indicators.macdDaily.signal,
            macdHistDaily: indicators.macdDaily.histogram,
            macdWeekly: indicators.macdWeekly.macd,
            macdSignalWeekly: indicators.macdWeekly.signal,
            macdHistWeekly: indicators.macdWeekly.histogram,
            ma20w: indicators.ma20w,
            ma40w: indicators.ma40w,
            weeklyAtomic: indicators.weeklyAtomic,
            dailyAtomic: indicators.dailyAtomic,
            finalClassification: indicators.finalClassification,
            coefficient: indicators.coefficient,
            executionMode: indicators.executionMode,
          },
        });
      } catch (e) {
        console.error(`Failed to calculate technicals for ${etf.code}:`, e);
      }
    }
  }

  // 7. 创建释放计划
  for (const rp of SEED_RELEASE_PLANS) {
    const acc = await db.cashAccount.findUnique({ where: { accountType: rp.accountType } });
    if (acc) {
      const existing = await db.releasePlan.findFirst({ where: { accountId: acc.id, state: 'releasing' } });
      if (!existing) {
        await db.releasePlan.create({
          data: {
            planType: rp.planType,
            accountId: acc.id,
            assignedAsset: rp.assignedAsset,
            state: rp.state,
            weeksTotal: rp.weeksTotal,
            weeksRemaining: rp.weeksRemaining,
            balance: rp.balanceCents,
            weeklyPlanned: Math.round(rp.balanceCents / Math.max(1, rp.weeksRemaining)),
          },
        });
      }
    }
  }

  return {
    seeded: true,
    version: 'V5.0',
    etfs: DEFAULT_ETFS.length,
    dataSource: 'eastmoney+tencent',
  };
}
