// V5.0 共享类型定义

// 金额统一使用 number（整数分），前端展示时格式化为元
export type Cents = number;

export type EtfCategory = 'a_share_broad' | 'dividend' | 'overseas_qdii' | 'tech';

export type QualityStatus = 'valid' | 'degraded' | 'stale' | 'conflict' | 'missing';

export type DataGateScope =
  | 'global_block'
  | 'per_asset_block'
  | 'disable_enhanced'
  | 'technical_fallback'
  | 'macro_suppress_only';

export type RiskLevel = 'none' | 'soft_control' | 'soft_stop' | 'hard_veto';

export type ExecutionMode = 'immediate' | 'staged' | 'wait_pullback' | 'base_only';

export type TechnicalClass =
  | 'strong'
  | 'conflict'
  | 'very_weak'
  | 'improving'
  | 'weak'
  | 'neutral'
  | 'unavailable';

export type OrderStatus =
  | 'draft'
  | 'calculating'
  | 'blocked'
  | 'ready_for_review'
  | 'confirmed'
  | 'rejected'
  | 'partially_executed'
  | 'executed'
  | 'expired'
  | 'cancelled'
  | 'reconciled';

export type CashAccountType =
  | 'daily_cash'
  | 'weekly_unallocated_cash'
  | 'rebalance_equity_reserve'
  | 'qdii_suspense_1'
  | 'qdii_suspense_2'
  | 'manual_cash'
  | 'weekly_contribution_committed';

export type ReleasePlanState = 'idle' | 'releasing' | 'paused' | 'completed';
export type ReleasePlanType = 'qdii_release' | 'rebalance_release';

export interface EtfConfig {
  code: string;
  name: string;
  category: EtfCategory;
  market: string;
  isQdii: boolean;
  underlyingIndex?: string;
  lotSize: number;
  targetRatio: number; // 0-1
  valuationMethod: ValuationMethod;
}

export type ValuationMethod =
  | 'pe_positive'
  | 'pb_conservative'
  | 'dividend_reverse'
  | 'qdii_underlying'
  | 'a500_proxy';

export interface StrategyParameters {
  version: string;
  etfs: EtfConfig[];
  weeklyBudgetCents: Cents;
  basicRatio: number; // 0.4
  enhancedRatio: number; // 0.6
  singleAssetCapRatio: number; // 0.7
  valuationThresholds: {
    highOvervalued: number;
    highExtreme: number;
    dividendLow: number;
    dividendExtreme: number;
  };
  qdiiPremiumBlock: number;
  qdiiPremiumAvgBlock: number;
  qdiiPremiumAvgDays: number;
  rebalance: {
    aBroad: { overWeight: number; percentile: number; sellRatio: number }[];
    dividend: { overWeight: number; percentile: number; sellRatio: number }[];
    qdii: { overWeight: number; premiumPct: number; sellRatio: number }[];
  };
  technicalCoefficients: Record<TechnicalClass, number>;
  orderExpiryDays: number;
}

export interface HoldingInput {
  etfCode: string;
  shares: number;
  costPriceCents: Cents;
  marketValueCents: Cents;
}

export interface MarketDataInput {
  etfCode: string;
  priceCents: Cents;
  prevCloseCents: Cents;
  changePct: number;
  peTtm?: number;
  pb?: number;
  dividendYield?: number;
  premiumPct?: number;
  navPremiumPct?: number;
  valuationPct?: number;
  valuationMethod?: ValuationMethod;
  asOf: string;
  qualityStatus: QualityStatus;
  qualityReason?: string;
  source: string;
}

export interface TechnicalInput {
  etfCode: string;
  finalClassification: TechnicalClass;
  coefficient: number;
  executionMode: ExecutionMode;
  weeklyAtomic?: string;
  dailyAtomic?: string;
}

export interface CashAccountState {
  accountType: CashAccountType;
  accountName: string;
  assignedAsset?: string;
  openingBalance: Cents;
  currentBalance: Cents;
}

export interface LedgerEntry {
  debitAccountType: CashAccountType;
  creditAccountType: CashAccountType;
  amount: Cents;
  sourceEvent: string;
  referenceId?: string;
  memo?: string;
}

export interface V5CalculationResult {
  weekKey: string;
  strategyVersion: string;
  frozenAt: string;
  eabCents: Cents;
  totalHoldingsCents: Cents;
  totalCashCents: Cents;
  totalAssetsCents: Cents;
  perEtf: PerEtfResult[];
  orders: OrderResult[];
  cashAccounts: CashAccountState[];
  ledgerEntries: LedgerEntry[];
  conservation: ConservationResult;
  blockReasons: string[];
  audit: CalculationAudit;
}

export interface PerEtfResult {
  etfCode: string;
  etfName: string;
  category: EtfCategory;
  targetRatio: number;
  targetValueCents: Cents;
  currentValueCents: Cents;
  syntheticValueCents: Cents;
  gapCents: Cents;
  valuationPct?: number;
  valuationMethod?: ValuationMethod;
  riskLevel: RiskLevel;
  riskReason?: string;
  technicalClass: TechnicalClass;
  technicalCoefficient: number;
  executionMode: ExecutionMode;
  basicAmountCents: Cents;
  enhancedAmountCents: Cents;
  releaseAmountCents: Cents;
  totalBuyCents: Cents;
  plannedShares: number;
  suspendedCents: Cents;
  qualityStatus: QualityStatus;
}

export interface OrderResult {
  etfCode: string;
  etfName: string;
  side: 'buy' | 'sell';
  bucket: 'basic' | 'enhanced' | 'release' | 'rebalance';
  plannedAmountCents: Cents;
  plannedShares: number;
  plannedPriceCents: Cents;
  mode: ExecutionMode;
}

export interface ConservationResult {
  totalConservationOk: boolean;
  perAccountOk: boolean;
  accountChecks: { accountType: CashAccountType; opening: Cents; inflow: Cents; outflow: Cents; closing: Cents; ok: boolean }[];
  totalInflow: Cents;
  totalOutflow: Cents;
  totalSources: Cents;
  totalDestinations: Cents;
}

export interface CalculationAudit {
  strategyVersion: string;
  inputHashes: { holdings: string; cash: string; market: string };
  steps: AuditStep[];
  traceId: string;
}

export interface AuditStep {
  name: string;
  description: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  durationMs: number;
}
