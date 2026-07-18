import { db } from '@/lib/db';
import { V5_DEFAULT_STRATEGY, DEFAULT_ETFS, CASH_ACCOUNT_DEFS } from '@/lib/v5/constants';
import type { MarketDataInput, TechnicalInput, HoldingInput, CashAccountState } from '@/lib/v5/types';

// 模拟持仓（当前 ETF 持仓快照）
export const SEED_HOLDINGS: HoldingInput[] = [
  { etfCode: '510300', shares: 12000, costPriceCents: 412, marketValueCents: 12000 * 435 }, // 沪深300
  { etfCode: '510500', shares: 8000, costPriceCents: 621, marketValueCents: 8000 * 658 },
  { etfCode: '510880', shares: 15000, costPriceCents: 285, marketValueCents: 15000 * 298 },
  { etfCode: '588000', shares: 6000, costPriceCents: 1025, marketValueCents: 6000 * 985 },
  { etfCode: '513100', shares: 4000, costPriceCents: 1580, marketValueCents: 4000 * 2120 },
  { etfCode: '513500', shares: 3500, costPriceCents: 1420, marketValueCents: 3500 * 1685 },
];

// 模拟行情数据
export const SEED_MARKET_DATA: MarketDataInput[] = [
  {
    etfCode: '510300', priceCents: 435, prevCloseCents: 432, changePct: 0.69,
    peTtm: 12.8, pb: 1.42, valuationPct: 35.2, valuationMethod: 'pe_positive',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'akshare',
  },
  {
    etfCode: '510500', priceCents: 658, prevCloseCents: 651, changePct: 1.08,
    peTtm: 22.5, pb: 2.05, valuationPct: 52.8, valuationMethod: 'pe_positive',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'akshare',
  },
  {
    etfCode: '510880', priceCents: 298, prevCloseCents: 297, changePct: 0.34,
    dividendYield: 4.85, pb: 0.78, valuationPct: 28.5, valuationMethod: 'dividend_reverse',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'akshare',
  },
  {
    etfCode: '588000', priceCents: 985, prevCloseCents: 972, changePct: 1.34,
    peTtm: 58.2, pb: 6.85, valuationPct: 68.5, valuationMethod: 'pb_conservative',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'akshare',
  },
  {
    etfCode: '513100', priceCents: 2120, prevCloseCents: 2098, changePct: 1.05,
    premiumPct: 4.32, navPremiumPct: 4.32, valuationPct: 88.5, valuationMethod: 'qdii_underlying',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'eastmoney', qualityReason: undefined,
  },
  {
    etfCode: '513500', priceCents: 1685, prevCloseCents: 1672, changePct: 0.78,
    premiumPct: 2.15, navPremiumPct: 2.15, valuationPct: 72.3, valuationMethod: 'qdii_underlying',
    asOf: new Date().toISOString(), qualityStatus: 'valid', source: 'eastmoney',
  },
];

// 模拟技术指标
export const SEED_TECHNICALS: TechnicalInput[] = [
  { etfCode: '510300', finalClassification: 'improving', coefficient: 1.2, executionMode: 'staged', weeklyAtomic: 'below_ma', dailyAtomic: 'confirm_up' },
  { etfCode: '510500', finalClassification: 'neutral', coefficient: 1.0, executionMode: 'immediate', weeklyAtomic: 'above_ma', dailyAtomic: 'none' },
  { etfCode: '510880', finalClassification: 'strong', coefficient: 1.5, executionMode: 'staged', weeklyAtomic: 'gold_cross', dailyAtomic: 'confirm_up' },
  { etfCode: '588000', finalClassification: 'improving', coefficient: 1.2, executionMode: 'staged', weeklyAtomic: 'below_ma', dailyAtomic: 'confirm_up' },
  { etfCode: '513100', finalClassification: 'conflict', coefficient: 1.0, executionMode: 'wait_pullback', weeklyAtomic: 'gold_cross', dailyAtomic: 'confirm_down' },
  { etfCode: '513500', finalClassification: 'neutral', coefficient: 1.0, executionMode: 'immediate', weeklyAtomic: 'above_ma', dailyAtomic: 'none' },
];

// 模拟现金账户（openingBalance = currentBalance，代表期初状态）
export const SEED_CASH_ACCOUNTS: CashAccountState[] = [
  { accountType: 'daily_cash', accountName: '日常现金', openingBalance: 500000, currentBalance: 500000 },
  { accountType: 'weekly_unallocated_cash', accountName: '普通未分配现金', openingBalance: 320000, currentBalance: 320000 },
  { accountType: 'rebalance_equity_reserve', accountName: '再平衡权益备用金', openingBalance: 0, currentBalance: 0 },
  { accountType: 'qdii_suspense_1', accountName: 'QDII挂起池-纳指100', assignedAsset: '513100', openingBalance: 450000, currentBalance: 450000 },
  { accountType: 'qdii_suspense_2', accountName: 'QDII挂起池-标普500', assignedAsset: '513500', openingBalance: 0, currentBalance: 0 },
  { accountType: 'manual_cash', accountName: '手工现金', openingBalance: 0, currentBalance: 0 },
  { accountType: 'weekly_contribution_committed', accountName: '本周承诺注资', openingBalance: 500000, currentBalance: 500000 },
];

// 模拟释放计划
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

  // 4. 创建持仓
  for (const h of SEED_HOLDINGS) {
    const existing = await db.holding.findFirst({ where: { etfCode: h.etfCode } });
    if (!existing) {
      await db.holding.create({
        data: {
          etfCode: h.etfCode,
          shares: h.shares,
          costPriceCents: h.costPriceCents,
          marketValueCents: h.marketValueCents,
          source: 'manual',
          confirmedAt: new Date(),
        },
      });
    }
  }

  // 5. 创建行情数据
  for (const md of SEED_MARKET_DATA) {
    await db.marketData.create({
      data: {
        etfCode: md.etfCode,
        priceCents: md.priceCents,
        prevCloseCents: md.prevCloseCents,
        changePct: md.changePct,
        peTtm: md.peTtm,
        pb: md.pb,
        dividendYield: md.dividendYield,
        premiumPct: md.premiumPct,
        navPremiumPct: md.navPremiumPct,
        valuationPct: md.valuationPct,
        valuationMethod: md.valuationMethod,
        asOf: new Date(md.asOf),
        qualityStatus: md.qualityStatus,
        qualityReason: md.qualityReason,
        source: md.source,
      },
    });
  }

  // 6. 创建技术状态
  const weekKey = getWeekKeySimple();
  for (const t of SEED_TECHNICALS) {
    const existing = await db.technicalState.findFirst({ where: { etfCode: t.etfCode, weekKey } });
    if (!existing) {
      await db.technicalState.create({
        data: {
          etfCode: t.etfCode,
          weekKey,
          finalClassification: t.finalClassification,
          coefficient: t.coefficient,
          executionMode: t.executionMode,
          weeklyAtomic: t.weeklyAtomic,
          dailyAtomic: t.dailyAtomic,
        },
      });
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

  return { seeded: true, version: 'V5.0', etfs: DEFAULT_ETFS.length };
}

function getWeekKeySimple(): string {
  const d = new Date();
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}
