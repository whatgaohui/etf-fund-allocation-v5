import type {
  AuditStep,
  CashAccountState,
  CashAccountType,
  Cents,
  ConservationResult,
  EtfConfig,
  HoldingInput,
  LedgerEntry,
  MarketDataInput,
  PerEtfResult,
  QualityStatus,
  RiskLevel,
  StrategyParameters,
  TechnicalClass,
  TechnicalInput,
  V5CalculationResult,
  OrderResult,
  ExecutionMode,
} from './types';
import { DEFAULT_ETFS } from './constants';

// ---------- 工具函数 ----------

export function yuanToCents(yuan: number): Cents {
  return Math.round(yuan * 100);
}

export function centsToYuan(cents: Cents): number {
  return cents / 100;
}

export function formatCents(cents: Cents): string {
  const yuan = cents / 100;
  return yuan.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function roundToLot(amountCents: Cents, priceCents: Cents, lotSize: number): { shares: number; usedCents: Cents; remainderCents: Cents } {
  if (priceCents <= 0) return { shares: 0, usedCents: 0, remainderCents: amountCents };
  const lots = Math.floor(amountCents / (priceCents * lotSize));
  const shares = lots * lotSize;
  const usedCents = shares * priceCents;
  const remainderCents = amountCents - usedCents;
  return { shares, usedCents, remainderCents };
}

// 简单哈希（用于快照指纹，非加密用途）
export function simpleHash(input: unknown): string {
  const str = JSON.stringify(input);
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(16).padStart(8, '0');
}

export function getWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

// ---------- 数据门禁 ----------

export interface DataGateResult {
  globalBlock: boolean;
  perAssetBlock: Set<string>;
  disableEnhanced: Set<string>;
  technicalFallback: Set<string>;
  macroSuppress: boolean;
  blockReasons: string[];
}

export function evaluateDataGate(
  marketData: MarketDataInput[],
  technicals: TechnicalInput[],
  holdings: HoldingInput[]
): DataGateResult {
  const result: DataGateResult = {
    globalBlock: false,
    perAssetBlock: new Set(),
    disableEnhanced: new Set(),
    technicalFallback: new Set(),
    macroSuppress: false,
    blockReasons: [],
  };

  // 账户级（持仓）数据缺失 -> 全局阻断
  const missingHoldings = holdings.filter((h) => h.marketValueCents <= 0 && h.shares > 0);
  if (missingHoldings.length > 0) {
    result.globalBlock = true;
    result.blockReasons.push(`持仓市值缺失: ${missingHoldings.map((h) => h.etfCode).join(', ')}`);
  }

  for (const md of marketData) {
    if (md.qualityStatus === 'missing' || md.qualityStatus === 'conflict') {
      result.perAssetBlock.add(md.etfCode);
      result.blockReasons.push(`${md.etfCode} 数据${md.qualityStatus === 'missing' ? '缺失' : '冲突'}: ${md.qualityReason || '原因未记录'}`);
    } else if (md.qualityStatus === 'stale') {
      result.disableEnhanced.add(md.etfCode);
    }
  }

  for (const t of technicals) {
    if (t.finalClassification === 'unavailable') {
      result.technicalFallback.add(t.etfCode);
    }
  }

  return result;
}

// ---------- 估值与风控判定 ----------

export interface RiskAssessment {
  level: RiskLevel;
  reason: string;
  valuationPct?: number;
  valuationMethod?: string;
}

export function assessRisk(
  etf: EtfConfig,
  marketData: MarketDataInput | undefined,
  strategy: StrategyParameters
): RiskAssessment {
  if (!marketData) {
    return { level: 'hard_veto', reason: '行情数据缺失' };
  }

  // QDII 溢价硬否决
  if (etf.isQdii && marketData.premiumPct !== undefined) {
    if (marketData.premiumPct > strategy.qdiiPremiumBlock) {
      return {
        level: 'hard_veto',
        reason: `QDII溢价 ${marketData.premiumPct.toFixed(2)}% > ${strategy.qdiiPremiumBlock}% 阈值，禁止场内买入`,
        valuationPct: marketData.valuationPct,
        valuationMethod: etf.valuationMethod,
      };
    }
  }

  const vp = marketData.valuationPct;
  if (vp === undefined) {
    return { level: 'none', reason: '估值数据不可用，仅执行基础仓', valuationPct: undefined, valuationMethod: etf.valuationMethod };
  }

  // 红利反向分位：分位越低越贵
  if (etf.valuationMethod === 'dividend_reverse') {
    if (vp <= strategy.valuationThresholds.dividendExtreme) {
      return { level: 'soft_stop', reason: `红利股息率分位 ${vp.toFixed(1)}% ≤ ${strategy.valuationThresholds.dividendExtreme}%（极端高估），基础仓与增强仓均为0`, valuationPct: vp, valuationMethod: etf.valuationMethod };
    }
    if (vp <= strategy.valuationThresholds.dividendLow) {
      return { level: 'soft_control', reason: `红利股息率分位 ${vp.toFixed(1)}% ≤ ${strategy.valuationThresholds.dividendLow}%（高估），仅保留基础仓`, valuationPct: vp, valuationMethod: etf.valuationMethod };
    }
    return { level: 'none', reason: '估值正常', valuationPct: vp, valuationMethod: etf.valuationMethod };
  }

  // PE/PB/QDII 底层正向分位：分位越高越贵
  if (vp >= strategy.valuationThresholds.highExtreme) {
    return { level: 'soft_stop', reason: `估值分位 ${vp.toFixed(1)}% ≥ ${strategy.valuationThresholds.highExtreme}%（极端高估），基础仓与增强仓均为0`, valuationPct: vp, valuationMethod: etf.valuationMethod };
  }
  if (vp >= strategy.valuationThresholds.highOvervalued) {
    return { level: 'soft_control', reason: `估值分位 ${vp.toFixed(1)}% ≥ ${strategy.valuationThresholds.highOvervalued}%（高估），仅保留基础仓`, valuationPct: vp, valuationMethod: etf.valuationMethod };
  }
  return { level: 'none', reason: '估值正常', valuationPct: vp, valuationMethod: etf.valuationMethod };
}

// ---------- 技术分类器 ----------

export function classifyTechnical(
  macdDaily: number | undefined,
  macdSignalDaily: number | undefined,
  macdWeekly: number | undefined,
  macdSignalWeekly: number | undefined,
  ma20w: number | undefined,
  ma40w: number | undefined,
  price: number | undefined
): { weeklyAtomic: string; dailyAtomic: string; finalClass: TechnicalClass; coefficient: number; executionMode: ExecutionMode } {
  if ([macdDaily, macdSignalDaily, macdWeekly, macdSignalWeekly, ma20w, ma40w, price].some((v) => v === undefined)) {
    return { weeklyAtomic: 'none', dailyAtomic: 'none', finalClass: 'unavailable', coefficient: 1.0, executionMode: 'immediate' };
  }

  // 周线原子状态
  let weeklyAtomic = 'none';
  const weeklyCross = (macdWeekly! - macdSignalWeekly!) * (macdWeekly! - macdSignalWeekly!); // 不用
  void weeklyCross;
  if (macdWeekly! > macdSignalWeekly! && price! > ma20w! && price! > ma40w!) {
    weeklyAtomic = 'gold_cross';
  } else if (macdWeekly! < macdSignalWeekly! && price! < ma20w! && price! < ma40w!) {
    weeklyAtomic = 'dead_cross';
  } else if (price! > ma20w!) {
    weeklyAtomic = 'above_ma';
  } else {
    weeklyAtomic = 'below_ma';
  }

  // 日线原子状态
  let dailyAtomic = 'none';
  if (macdDaily! > macdSignalDaily!) {
    dailyAtomic = 'confirm_up';
  } else if (macdDaily! < macdSignalDaily!) {
    dailyAtomic = 'confirm_down';
  }

  // 最终互斥分类
  let finalClass: TechnicalClass = 'neutral';
  if (weeklyAtomic === 'gold_cross' && dailyAtomic === 'confirm_up') {
    finalClass = 'strong';
  } else if (weeklyAtomic === 'dead_cross' && dailyAtomic === 'confirm_down') {
    finalClass = 'very_weak';
  } else if (weeklyAtomic === 'gold_cross' && dailyAtomic === 'confirm_down') {
    finalClass = 'conflict'; // 金叉后快速死叉
  } else if (weeklyAtomic === 'below_ma' && dailyAtomic === 'confirm_up') {
    finalClass = 'improving';
  } else if (weeklyAtomic === 'below_ma' && dailyAtomic === 'confirm_down') {
    finalClass = 'weak';
  } else if (weeklyAtomic === 'above_ma') {
    finalClass = dailyAtomic === 'confirm_up' ? 'strong' : 'neutral';
  } else {
    finalClass = 'neutral';
  }

  const coefficientMap: Record<TechnicalClass, number> = {
    strong: 1.5,
    conflict: 1.0,
    improving: 1.2,
    neutral: 1.0,
    weak: 0.8,
    very_weak: 0.5,
    unavailable: 1.0,
  };

  // 执行模式映射
  let executionMode: ExecutionMode = 'immediate';
  if (finalClass === 'strong') executionMode = 'staged'; // 强势默认分批，不追单日急涨
  else if (finalClass === 'conflict') executionMode = 'wait_pullback';
  else if (finalClass === 'very_weak' || finalClass === 'weak') executionMode = 'base_only';
  else if (finalClass === 'improving') executionMode = 'staged';
  else executionMode = 'immediate';

  return { weeklyAtomic, dailyAtomic, finalClass, coefficient: coefficientMap[finalClass], executionMode };
}

// ---------- V5 主计算引擎 ----------

export interface V5EngineInput {
  strategy: StrategyParameters;
  holdings: HoldingInput[];
  marketData: MarketDataInput[];
  technicals: TechnicalInput[];
  cashAccounts: CashAccountState[];
  releasePlans?: ReleasePlanInput[];
  weeklyContributionCents?: Cents; // 当周实际注资（可不同于策略周预算）
}

export interface ReleasePlanInput {
  planType: 'qdii_release' | 'rebalance_release';
  accountType: CashAccountType;
  assignedAsset: string;
  state: 'idle' | 'releasing' | 'paused' | 'completed';
  weeksTotal: number;
  weeksRemaining: number;
  balanceCents: Cents;
}

export function runV5Engine(input: V5EngineInput): V5CalculationResult {
  const steps: AuditStep[] = [];
  const traceId = `trace_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const t0 = Date.now();
  const { strategy, holdings, marketData, technicals, cashAccounts, releasePlans = [] } = input;

  const weekKey = getWeekKey();
  const frozenAt = new Date().toISOString();

  // 当周注资（默认等于策略周预算）
  const weeklyContributionCents = input.weeklyContributionCents ?? strategy.weeklyBudgetCents;

  // ---- Step 1: 数据门禁 ----
  const t1 = Date.now();
  const gate = evaluateDataGate(marketData, technicals, holdings);
  steps.push({
    name: 'data_gate',
    description: '数据质量门禁评估',
    inputs: { marketDataCount: marketData.length, holdingsCount: holdings.length },
    outputs: { globalBlock: gate.globalBlock, perAssetBlock: Array.from(gate.perAssetBlock), disableEnhanced: Array.from(gate.disableEnhanced) },
    durationMs: Date.now() - t1,
  });

  // ---- Step 2: 计算 EAB（权益配置基准） ----
  const t2 = Date.now();
  // EAB = 当前权益市值 + 仍承诺投入权益的资金（本周注资 + QDII挂起 + 再平衡备用金）
  const totalHoldingsCents = holdings.reduce((s, h) => s + h.marketValueCents, 0);
  const qdiiSuspenseTotal = cashAccounts
    .filter((a) => a.accountType.startsWith('qdii_suspense'))
    .reduce((s, a) => s + a.currentBalance, 0);
  const rebalanceReserve = cashAccounts
    .filter((a) => a.accountType === 'rebalance_equity_reserve')
    .reduce((s, a) => s + a.currentBalance, 0);
  const eabCents = totalHoldingsCents + weeklyContributionCents + qdiiSuspenseTotal + rebalanceReserve;

  steps.push({
    name: 'compute_eab',
    description: '计算权益配置基准 EAB',
    inputs: { totalHoldings: totalHoldingsCents, weeklyContribution: weeklyContributionCents, qdiiSuspense: qdiiSuspenseTotal, rebalanceReserve },
    outputs: { eab: eabCents },
    durationMs: Date.now() - t2,
  });

  // ---- Step 3: 逐 ETF 计算目标、缺口、风控、分桶 ----
  const t3 = Date.now();
  const perEtfResults: PerEtfResult[] = [];
  const orders: OrderResult[] = [];
  const newLedgerEntries: LedgerEntry[] = [];

  // 基础仓预算 = 周注资 * 40%；增强仓预算 = 周注资 * 60%
  const basicBudgetCents = Math.round(weeklyContributionCents * strategy.basicRatio);
  const enhancedBudgetCents = Math.round(weeklyContributionCents * strategy.enhancedRatio);

  // 单标的上限 = 周注资 * 70%
  const singleAssetCapCents = Math.round(weeklyContributionCents * strategy.singleAssetCapRatio);

  let totalBasicAllocated = 0;
  let totalEnhancedAllocated = 0;
  let totalSuspended = 0;
  let totalReleased = 0;

  for (const etf of strategy.etfs) {
    const holding = holdings.find((h) => h.etfCode === etf.code);
    const md = marketData.find((m) => m.etfCode === etf.code);
    const tech = technicals.find((t) => t.etfCode === etf.code);

    const currentValueCents = holding?.marketValueCents ?? 0;
    const targetValueCents = Math.round(eabCents * etf.targetRatio);

    // 合成持仓 = 当前市值 + 该标的 QDII 挂起资金
    const suspenseForThis = cashAccounts
      .filter((a) => a.accountType.startsWith('qdii_suspense') && a.assignedAsset === etf.code)
      .reduce((s, a) => s + a.currentBalance, 0);
    const syntheticValueCents = currentValueCents + suspenseForThis;

    // 缺口 = 目标 - 合成持仓
    const gapCents = Math.max(0, targetValueCents - syntheticValueCents);

    // 风控判定
    const risk = assessRisk(etf, md, strategy);

    // 技术状态
    const techClass = tech?.finalClassification ?? 'unavailable';
    const techCoeff = tech?.coefficient ?? 1.0;
    const execMode = tech?.executionMode ?? 'immediate';

    // 数据门禁影响
    const isPerAssetBlocked = gate.perAssetBlock.has(etf.code);
    const isEnhancedDisabled = gate.disableEnhanced.has(etf.code) || md?.qualityStatus === 'stale';

    // ---- 基础仓金额 ----
    let basicAmountCents: Cents = 0;
    if (!isPerAssetBlocked && risk.level !== 'hard_veto' && risk.level !== 'soft_stop') {
      // 基础仓 = min(缺口, 基础预算按比例分配, 单标的上限)
      const proportionalBasic = Math.min(gapCents, Math.round(basicBudgetCents * etf.targetRatio / strategy.etfs.reduce((s, e) => s + e.targetRatio, 0)));
      basicAmountCents = Math.min(proportionalBasic, singleAssetCapCents);
    }

    // ---- 增强仓金额 ----
    let enhancedAmountCents: Cents = 0;
    if (!isPerAssetBlocked && risk.level === 'none' && !isEnhancedDisabled) {
      // 增强仓 = min(剩余缺口, 增强预算按比例 * 技术系数, 单标的上限 - 基础仓)
      const remainingGap = Math.max(0, gapCents - basicAmountCents);
      const proportionalEnhanced = Math.round(enhancedBudgetCents * etf.targetRatio * techCoeff);
      const enhancedCap = Math.max(0, singleAssetCapCents - basicAmountCents);
      enhancedAmountCents = Math.min(remainingGap, proportionalEnhanced, enhancedCap);
    }

    // base_only 模式清零增强仓
    if (execMode === 'base_only') {
      enhancedAmountCents = 0;
    }

    // ---- QDII 挂起 ----
    let suspendedCents: Cents = 0;
    if (risk.level === 'hard_veto' && etf.isQdii) {
      // 该标的名义基础+增强额进入挂起池
      const nominalBasic = Math.min(gapCents, Math.round(basicBudgetCents * etf.targetRatio));
      const nominalEnhanced = Math.min(Math.max(0, gapCents - nominalBasic), Math.round(enhancedBudgetCents * etf.targetRatio * techCoeff));
      suspendedCents = nominalBasic + nominalEnhanced;
      totalSuspended += suspendedCents;
    }

    // ---- 释放金额（QDII 或再平衡备用金） ----
    let releaseAmountCents: Cents = 0;
    const releasePlan = releasePlans.find((p) => p.assignedAsset === etf.code && p.state === 'releasing' && p.balanceCents > 0);
    if (releasePlan) {
      // planned_release = pending_balance / max(1, weeks_remaining)
      const plannedRelease = Math.round(releasePlan.balanceCents / Math.max(1, releasePlan.weeksRemaining));
      // actual_release = min(planned, balance, budget*ratio*2.0, max(0, EAB*(ratio+5pp) - current))
      const cap1 = Math.round(strategy.weeklyBudgetCents * etf.targetRatio * 2.0);
      const cap2 = Math.max(0, Math.round(eabCents * (etf.targetRatio + 0.05)) - currentValueCents);
      releaseAmountCents = Math.min(plannedRelease, releasePlan.balanceCents, cap1, cap2);
      totalReleased += releaseAmountCents;
    }

    // ---- 合计买入 ----
    const totalBuyCents = basicAmountCents + enhancedAmountCents + releaseAmountCents;

    // ---- 按手数取整 ----
    const priceCents = md?.priceCents ?? 0;
    const basicRounded = roundToLot(basicAmountCents, priceCents, etf.lotSize);
    const enhancedRounded = roundToLot(enhancedAmountCents, priceCents, etf.lotSize);
    const releaseRounded = roundToLot(releaseAmountCents, priceCents, etf.lotSize);
    const plannedShares = basicRounded.shares + enhancedRounded.shares + releaseRounded.shares;
    const finalBasic = basicRounded.usedCents;
    const finalEnhanced = enhancedRounded.usedCents;
    const finalRelease = releaseRounded.usedCents;

    totalBasicAllocated += finalBasic;
    totalEnhancedAllocated += finalEnhanced;

    perEtfResults.push({
      etfCode: etf.code,
      etfName: etf.name,
      category: etf.category,
      targetRatio: etf.targetRatio,
      targetValueCents,
      currentValueCents,
      syntheticValueCents,
      gapCents,
      valuationPct: risk.valuationPct,
      valuationMethod: etf.valuationMethod as PerEtfResult['valuationMethod'],
      riskLevel: risk.level,
      riskReason: risk.reason,
      technicalClass: techClass,
      technicalCoefficient: techCoeff,
      executionMode: execMode,
      basicAmountCents: finalBasic,
      enhancedAmountCents: finalEnhanced,
      releaseAmountCents: finalRelease,
      totalBuyCents: finalBasic + finalEnhanced + finalRelease,
      plannedShares,
      suspendedCents,
      qualityStatus: md?.qualityStatus ?? 'missing',
    });

    // 生成订单
    if (finalBasic > 0) {
      orders.push({ etfCode: etf.code, etfName: etf.name, side: 'buy', bucket: 'basic', plannedAmountCents: finalBasic, plannedShares: basicRounded.shares, plannedPriceCents: priceCents, mode: execMode });
    }
    if (finalEnhanced > 0) {
      orders.push({ etfCode: etf.code, etfName: etf.name, side: 'buy', bucket: 'enhanced', plannedAmountCents: finalEnhanced, plannedShares: enhancedRounded.shares, plannedPriceCents: priceCents, mode: execMode });
    }
    if (finalRelease > 0) {
      orders.push({ etfCode: etf.code, etfName: etf.name, side: 'buy', bucket: 'release', plannedAmountCents: finalRelease, plannedShares: releaseRounded.shares, plannedPriceCents: priceCents, mode: execMode });
    }
  }

  steps.push({
    name: 'per_etf_calc',
    description: '逐 ETF 计算目标、缺口、风控与分桶',
    inputs: { etfCount: strategy.etfs.length, basicBudget: basicBudgetCents, enhancedBudget: enhancedBudgetCents, singleAssetCap: singleAssetCapCents },
    outputs: { totalBasicAllocated, totalEnhancedAllocated, totalSuspended, totalReleased, orders: orders.length },
    durationMs: Date.now() - t3,
  });

  // ---- Step 4: 现金账本与守恒校验 ----
  const t4 = Date.now();

  // 构建期末现金账户
  const updatedAccounts: CashAccountState[] = cashAccounts.map((a) => ({ ...a }));

  // 本周注资：从 weekly_contribution_committed 流入 weekly_unallocated_cash
  const contributionAccount = updatedAccounts.find((a) => a.accountType === 'weekly_contribution_committed');
  const unallocatedAccount = updatedAccounts.find((a) => a.accountType === 'weekly_unallocated_cash');
  if (contributionAccount && unallocatedAccount && weeklyContributionCents > 0) {
    contributionAccount.currentBalance -= weeklyContributionCents;
    unallocatedAccount.currentBalance += weeklyContributionCents;
    newLedgerEntries.push({
      debitAccountType: 'weekly_unallocated_cash',
      creditAccountType: 'weekly_contribution_committed',
      amount: weeklyContributionCents,
      sourceEvent: 'contribution',
      memo: '本周承诺注资转入未分配现金',
    });
  }

  // 买入支出：从 weekly_unallocated_cash 流入 manual_cash（待执行投资资金）
  const totalBuyCents = totalBasicAllocated + totalEnhancedAllocated;
  const manualAccount = updatedAccounts.find((a) => a.accountType === 'manual_cash');
  if (unallocatedAccount && manualAccount && totalBuyCents > 0) {
    unallocatedAccount.currentBalance -= totalBuyCents;
    manualAccount.currentBalance += totalBuyCents;
    newLedgerEntries.push({
      debitAccountType: 'manual_cash',
      creditAccountType: 'weekly_unallocated_cash',
      amount: totalBuyCents,
      sourceEvent: 'calculation',
      memo: `本周买入支出 ${formatCents(totalBuyCents)}`,
    });
  }

  // QDII 挂起：从 weekly_unallocated_cash 流入对应 qdii_suspense
  if (totalSuspended > 0) {
    for (const per of perEtfResults) {
      if (per.suspendedCents > 0) {
        const suspenseAccount = updatedAccounts.find((a) => a.assignedAsset === per.etfCode && a.accountType.startsWith('qdii_suspense'));
        if (suspenseAccount && unallocatedAccount) {
          unallocatedAccount.currentBalance -= per.suspendedCents;
          suspenseAccount.currentBalance += per.suspendedCents;
          newLedgerEntries.push({
            debitAccountType: suspenseAccount.accountType,
            creditAccountType: 'weekly_unallocated_cash',
            amount: per.suspendedCents,
            sourceEvent: 'calculation',
            memo: `${per.etfName} 高溢价挂起`,
          });
        }
      }
    }
  }

  // 释放：从 qdii_suspense / rebalance_reserve 流入 manual_cash（待执行投资资金）
  if (totalReleased > 0) {
    for (const per of perEtfResults) {
      if (per.releaseAmountCents > 0) {
        const sourceAccount = updatedAccounts.find((a) => a.assignedAsset === per.etfCode && (a.accountType.startsWith('qdii_suspense') || a.accountType === 'rebalance_equity_reserve'));
        if (sourceAccount && manualAccount) {
          sourceAccount.currentBalance -= per.releaseAmountCents;
          manualAccount.currentBalance += per.releaseAmountCents;
          newLedgerEntries.push({
            debitAccountType: 'manual_cash',
            creditAccountType: sourceAccount.accountType,
            amount: per.releaseAmountCents,
            sourceEvent: 'release',
            memo: `${per.etfName} 释放资金买入`,
          });
        }
      }
    }
  }

  // 守恒校验
  const conservation = checkConservation(updatedAccounts, newLedgerEntries, weeklyContributionCents, totalBuyCents, totalSuspended, totalReleased);

  steps.push({
    name: 'cash_ledger',
    description: '现金账本成对记账与守恒校验',
    inputs: { weeklyContribution: weeklyContributionCents, totalBuy: totalBuyCents, totalSuspended, totalReleased },
    outputs: { totalConservationOk: conservation.totalConservationOk, perAccountOk: conservation.perAccountOk, ledgerEntries: newLedgerEntries.length },
    durationMs: Date.now() - t4,
  });

  // ---- 发布门禁 ----
  const blockReasons: string[] = [...gate.blockReasons];

  // 目标比例 != 100%
  const totalRatio = strategy.etfs.reduce((s, e) => s + e.targetRatio, 0);
  if (Math.abs(totalRatio - 1.0) > 0.0001) {
    blockReasons.push(`策略目标比例总和 ${(totalRatio * 100).toFixed(2)}% ≠ 100%`);
  }

  // 守恒失败
  if (!conservation.totalConservationOk) {
    blockReasons.push('总量资金守恒失败');
  }
  if (!conservation.perAccountOk) {
    blockReasons.push('逐账户资金守恒失败');
  }

  // 硬否决标的有场内金额
  for (const per of perEtfResults) {
    if (per.riskLevel === 'hard_veto' && (per.basicAmountCents > 0 || per.enhancedAmountCents > 0)) {
      blockReasons.push(`${per.etfCode} 硬否决但仍有场内买入金额`);
    }
  }

  // 超额
  for (const per of perEtfResults) {
    const external = per.basicAmountCents + per.enhancedAmountCents;
    if (external > singleAssetCapCents + 1) {
      blockReasons.push(`${per.etfCode} 外部资金 ${formatCents(external)} 超过单标的上限 ${formatCents(singleAssetCapCents)}`);
    }
  }

  steps.push({
    name: 'publish_gate',
    description: '计算发布门禁检查',
    inputs: { totalRatio, conservationOk: conservation.totalConservationOk && conservation.perAccountOk },
    outputs: { blocked: blockReasons.length > 0, reasons: blockReasons },
    durationMs: 0,
  });

  const totalCashCents = updatedAccounts.reduce((s, a) => s + a.currentBalance, 0);

  const audit = {
    strategyVersion: strategy.version,
    inputHashes: {
      holdings: simpleHash(holdings),
      cash: simpleHash(cashAccounts),
      market: simpleHash(marketData),
    },
    steps,
    traceId,
  };

  void t0;

  return {
    weekKey,
    strategyVersion: strategy.version,
    frozenAt,
    eabCents,
    totalHoldingsCents,
    totalCashCents,
    totalAssetsCents: totalHoldingsCents + totalCashCents,
    perEtf: perEtfResults,
    orders,
    cashAccounts: updatedAccounts,
    ledgerEntries: newLedgerEntries,
    conservation,
    blockReasons,
    audit,
  };
}

// ---------- 守恒校验 ----------

export function checkConservation(
  accounts: CashAccountState[],
  ledgerEntries: LedgerEntry[],
  weeklyContributionCents: Cents,
  totalBuyCents: Cents,
  totalSuspended: Cents,
  totalReleased: Cents
): ConservationResult {
  const accountChecks = accounts.map((acc) => {
    const inflow = ledgerEntries
      .filter((e) => e.debitAccountType === acc.accountType)
      .reduce((s, e) => s + e.amount, 0);
    const outflow = ledgerEntries
      .filter((e) => e.creditAccountType === acc.accountType)
      .reduce((s, e) => s + e.amount, 0);
    const closing = acc.openingBalance + inflow - outflow;
    const ok = closing === acc.currentBalance;
    return {
      accountType: acc.accountType,
      opening: acc.openingBalance,
      inflow,
      outflow,
      closing,
      ok,
    };
  });

  // 总量守恒：所有资金均为内部转移（注资、买入、挂起、释放都在现金账户间流转）
  // 因此：期初总额 = 期末总额
  const totalOpening = accounts.reduce((s, a) => s + a.openingBalance, 0);
  const totalClosing = accounts.reduce((s, a) => s + a.currentBalance, 0);
  const totalConservationOk = Math.abs(totalOpening - totalClosing) <= 1;

  // 借贷平衡：所有借方金额之和 = 所有贷方金额之和
  const totalDebit = ledgerEntries.reduce((s, e) => s + e.amount, 0);
  const totalCredit = ledgerEntries.reduce((s, e) => s + e.amount, 0);
  const ledgerBalanced = totalDebit === totalCredit;

  return {
    totalConservationOk: totalConservationOk && ledgerBalanced,
    perAccountOk: accountChecks.every((c) => c.ok),
    accountChecks,
    totalInflow: totalDebit,
    totalOutflow: totalCredit,
    totalSources: weeklyContributionCents + totalReleased,
    totalDestinations: totalBuyCents + totalSuspended,
  };
}

// ---------- 再平衡计算 ----------

export interface RebalanceResult {
  etfCode: string;
  etfName: string;
  sellAmountCents: Cents;
  reason: string;
  tier: string;
}

export function computeRebalance(
  strategy: StrategyParameters,
  holdings: HoldingInput[],
  marketData: MarketDataInput[],
  eabCents: Cents
): RebalanceResult[] {
  const results: RebalanceResult[] = [];

  for (const etf of strategy.etfs) {
    const holding = holdings.find((h) => h.etfCode === etf.code);
    const md = marketData.find((m) => m.etfCode === etf.code);
    if (!holding || !md) continue;

    const currentValue = holding.marketValueCents;
    const targetValue = Math.round(eabCents * etf.targetRatio);
    const overweightPct = targetValue > 0 ? ((currentValue - targetValue) / targetValue) * 100 : 0;

    if (overweightPct < 5) continue; // 未超配不卖

    let sellRatio = 0;
    let tier = '';
    let reason = '';

    if (etf.category === 'a_share_broad') {
      const vp = md.valuationPct ?? 0;
      const tiers = strategy.rebalance.aBroad;
      // 多档命中只执行最高档
      for (const t of [...tiers].sort((a, b) => b.sellRatio - a.sellRatio)) {
        if (overweightPct >= t.overWeight && vp >= t.percentile) {
          sellRatio = t.sellRatio;
          tier = `超配${t.overWeight}pp+估值${t.percentile}%`;
          reason = `A股宽基超配 ${overweightPct.toFixed(1)}% 且估值分位 ${vp.toFixed(1)}% ≥ ${t.percentile}%`;
          break;
        }
      }
    } else if (etf.category === 'dividend') {
      const vp = md.valuationPct ?? 100;
      const tiers = strategy.rebalance.dividend;
      for (const t of [...tiers].sort((a, b) => b.sellRatio - a.sellRatio)) {
        if (overweightPct >= t.overWeight && vp <= t.percentile) {
          sellRatio = t.sellRatio;
          tier = `超配${t.overWeight}pp+股息率分位${t.percentile}%`;
          reason = `红利超配 ${overweightPct.toFixed(1)}% 且股息率分位 ${vp.toFixed(1)}% ≤ ${t.percentile}%`;
          break;
        }
      }
    } else if (etf.category === 'overseas_qdii') {
      const premium = md.premiumPct ?? 0;
      const tiers = strategy.rebalance.qdii;
      for (const t of [...tiers].sort((a, b) => b.sellRatio - a.sellRatio)) {
        if (overweightPct >= t.overWeight && premium >= t.premiumPct) {
          sellRatio = t.sellRatio;
          tier = `超配${t.overWeight}pp+溢价${t.premiumPct}%`;
          reason = `QDII超配 ${overweightPct.toFixed(1)}% 且溢价 ${premium.toFixed(2)}% ≥ ${t.premiumPct}%`;
          break;
        }
      }
    }

    if (sellRatio > 0) {
      // 卖出金额 = 超配金额 * 卖出比例（不超过超配部分）
      const overweightAmount = currentValue - targetValue;
      const sellAmountCents = Math.min(Math.round(overweightAmount * sellRatio), overweightAmount);
      results.push({ etfCode: etf.code, etfName: etf.name, sellAmountCents, reason, tier });
    }
  }

  return results;
}

export { DEFAULT_ETFS };
