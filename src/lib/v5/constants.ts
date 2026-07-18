import type { EtfConfig, StrategyParameters, TechnicalClass } from './types';

// V5.0 六只核心 ETF 默认配置
export const DEFAULT_ETFS: EtfConfig[] = [
  {
    code: '510300',
    name: '沪深300ETF',
    category: 'a_share_broad',
    market: 'CN',
    isQdii: false,
    underlyingIndex: '000300',
    lotSize: 100,
    targetRatio: 0.25,
    valuationMethod: 'pe_positive',
  },
  {
    code: '510500',
    name: '中证500ETF',
    category: 'a_share_broad',
    market: 'CN',
    isQdii: false,
    underlyingIndex: '000905',
    lotSize: 100,
    targetRatio: 0.15,
    valuationMethod: 'pe_positive',
  },
  {
    code: '510880',
    name: '红利ETF',
    category: 'dividend',
    market: 'CN',
    isQdii: false,
    underlyingIndex: '000015',
    lotSize: 100,
    targetRatio: 0.15,
    valuationMethod: 'dividend_reverse',
  },
  {
    code: '588000',
    name: '科创50ETF',
    category: 'tech',
    market: 'CN',
    isQdii: false,
    underlyingIndex: '000688',
    lotSize: 100,
    targetRatio: 0.15,
    valuationMethod: 'pb_conservative',
  },
  {
    code: '513100',
    name: '纳指100ETF',
    category: 'overseas_qdii',
    market: 'US',
    isQdii: true,
    underlyingIndex: 'NDX',
    lotSize: 100,
    targetRatio: 0.15,
    valuationMethod: 'qdii_underlying',
  },
  {
    code: '513500',
    name: '标普500ETF',
    category: 'overseas_qdii',
    market: 'US',
    isQdii: true,
    underlyingIndex: 'SPX',
    lotSize: 100,
    targetRatio: 0.15,
    valuationMethod: 'qdii_underlying',
  },
];

// V5.0 技术系数映射
export const DEFAULT_TECH_COEFFICIENTS: Record<TechnicalClass, number> = {
  strong: 1.5,
  conflict: 1.0,
  improving: 1.2,
  neutral: 1.0,
  weak: 0.8,
  very_weak: 0.5,
  unavailable: 1.0,
};

// V5.0 默认策略参数
export const V5_DEFAULT_STRATEGY: StrategyParameters = {
  version: 'V5.0',
  etfs: DEFAULT_ETFS,
  weeklyBudgetCents: 5_000_00, // 5000 元/周
  basicRatio: 0.4,
  enhancedRatio: 0.6,
  singleAssetCapRatio: 0.7,
  valuationThresholds: {
    highOvervalued: 80, // 软风控
    highExtreme: 95, // 软停止
    dividendLow: 15,
    dividendExtreme: 10,
  },
  qdiiPremiumBlock: 3.0,
  qdiiPremiumAvgBlock: 2.5,
  qdiiPremiumAvgDays: 3,
  rebalance: {
    aBroad: [
      { overWeight: 5, percentile: 90, sellRatio: 0.2 },
      { overWeight: 8, percentile: 95, sellRatio: 0.3 },
      { overWeight: 10, percentile: 95, sellRatio: 0.5 },
    ],
    dividend: [
      { overWeight: 5, percentile: 10, sellRatio: 0.2 },
      { overWeight: 8, percentile: 10, sellRatio: 0.3 },
    ],
    qdii: [
      { overWeight: 5, premiumPct: 3, sellRatio: 0.2 },
      { overWeight: 8, premiumPct: 5, sellRatio: 0.3 },
    ],
  },
  technicalCoefficients: DEFAULT_TECH_COEFFICIENTS,
  orderExpiryDays: 7,
};

// 现金账户定义
export const CASH_ACCOUNT_DEFS = [
  { accountType: 'daily_cash', accountName: '日常现金', description: '生活备用，不参与定投' },
  { accountType: 'weekly_unallocated_cash', accountName: '普通未分配现金', description: '本周可分配定投资金' },
  { accountType: 'rebalance_equity_reserve', accountName: '再平衡权益备用金', description: '再平衡卖出款，下周起释放' },
  { accountType: 'qdii_suspense_1', accountName: 'QDII挂起池-纳指100', description: '513100 高溢价挂起资金', assignedAsset: '513100' },
  { accountType: 'qdii_suspense_2', accountName: 'QDII挂起池-标普500', description: '513500 高溢价挂起资金', assignedAsset: '513500' },
  { accountType: 'manual_cash', accountName: '手工现金', description: '手工录入的其他现金' },
  { accountType: 'weekly_contribution_committed', accountName: '本周承诺注资', description: '本周外部新增权益注资' },
] as const;

export const RISK_LEVEL_LABELS: Record<string, { label: string; color: string }> = {
  none: { label: '正常', color: 'text-emerald-600' },
  soft_control: { label: '软风控', color: 'text-amber-600' },
  soft_stop: { label: '软停止', color: 'text-orange-600' },
  hard_veto: { label: '硬否决', color: 'text-red-600' },
};

export const TECH_CLASS_LABELS: Record<TechnicalClass, { label: string; color: string }> = {
  strong: { label: '强势', color: 'text-emerald-600' },
  conflict: { label: '冲突', color: 'text-amber-600' },
  improving: { label: '改善中', color: 'text-sky-600' },
  neutral: { label: '中性', color: 'text-slate-600' },
  weak: { label: '偏弱', color: 'text-orange-600' },
  very_weak: { label: '极弱', color: 'text-red-600' },
  unavailable: { label: '不可用', color: 'text-muted-foreground' },
};

export const EXECUTION_MODE_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  immediate: { label: '立即执行', color: 'text-emerald-600', desc: '技术面强势确认，可一次性执行' },
  staged: { label: '分批执行', color: 'text-sky-600', desc: '分两次执行，降低择时风险' },
  wait_pullback: { label: '等待回踩', color: 'text-amber-600', desc: '等待回调确认后再执行' },
  base_only: { label: '仅基础仓', color: 'text-orange-600', desc: '只执行基础仓，清零增强仓' },
};

export const QUALITY_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  valid: { label: '有效', color: 'text-emerald-600' },
  degraded: { label: '降级', color: 'text-amber-600' },
  stale: { label: '过期', color: 'text-orange-600' },
  conflict: { label: '冲突', color: 'text-red-600' },
  missing: { label: '缺失', color: 'text-muted-foreground' },
};

export const CATEGORY_LABELS: Record<string, string> = {
  a_share_broad: 'A股宽基',
  dividend: '红利',
  overseas_qdii: '海外QDII',
  tech: '科技',
};

export const VALUATION_METHOD_LABELS: Record<string, string> = {
  pe_positive: 'PE正向分位',
  pb_conservative: 'PB保守分位',
  dividend_reverse: '红利反向分位',
  qdii_underlying: 'QDII底层指数',
  a500_proxy: 'A500代理',
};
