// V5.0 技术指标计算模块
// MACD(12,26,9) / MA20周 / MA40周 / 原子状态分类器

export interface OHLC {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface MACDResult {
  macd: number;
  signal: number;
  histogram: number;
}

export interface TechnicalIndicators {
  macdDaily: MACDResult;
  macdWeekly: MACDResult;
  ma20w: number;
  ma40w: number;
  weeklyAtomic: WeeklyAtomicState;
  dailyAtomic: DailyAtomicState;
  finalClassification: TechnicalClass;
  coefficient: number;
  executionMode: ExecutionMode;
}

export type WeeklyAtomicState = 'gold_cross' | 'dead_cross' | 'above_ma' | 'below_ma' | 'none';
export type DailyAtomicState = 'confirm_up' | 'confirm_down' | 'divergence' | 'none';

export type TechnicalClass =
  | 'strong'
  | 'conflict'
  | 'very_weak'
  | 'improving'
  | 'weak'
  | 'neutral'
  | 'unavailable';

export type ExecutionMode = 'immediate' | 'staged' | 'wait_pullback' | 'base_only';

// ---------- EMA 计算 ----------

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [];
  // 第一个 EMA = 第一个值
  ema[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    ema[i] = values[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

// ---------- MACD 计算 (12, 26, 9) ----------

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDResult[] {
  if (closes.length < slowPeriod) {
    return closes.map(() => ({ macd: 0, signal: 0, histogram: 0 }));
  }

  const emaFast = calculateEMA(closes, fastPeriod);
  const emaSlow = calculateEMA(closes, slowPeriod);

  const macdLine: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (i < slowPeriod - 1) {
      macdLine.push(0);
    } else {
      macdLine.push(emaFast[i] - emaSlow[i]);
    }
  }

  // Signal = EMA(MACD, 9)
  // 只对有效的 MACD 部分计算 EMA
  const validMacd = macdLine.slice(slowPeriod - 1);
  const signalValid = calculateEMA(validMacd, signalPeriod);

  const signalLine: number[] = new Array(slowPeriod - 1).fill(0).concat(signalValid);

  const results: MACDResult[] = [];
  for (let i = 0; i < closes.length; i++) {
    results.push({
      macd: macdLine[i],
      signal: signalLine[i],
      histogram: macdLine[i] - signalLine[i],
    });
  }

  return results;
}

// ---------- 简单移动平均 (SMA) ----------

export function calculateSMA(values: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      result.push(NaN);
    } else {
      const slice = values.slice(i - period + 1, i + 1);
      result.push(slice.reduce((s, v) => s + v, 0) / period);
    }
  }
  return result;
}

// ---------- 周线聚合 ----------

export function aggregateToWeekly(daily: OHLC[]): OHLC[] {
  if (daily.length === 0) return [];

  const weekly: OHLC[] = [];
  let currentWeek: OHLC | null = null;
  let currentWeekStart: Date | null = null;

  for (const day of daily) {
    const date = new Date(day.date);
    // 获取 ISO 周的星期一
    const dayOfWeek = date.getDay() || 7; // 周日=7
    const monday = new Date(date);
    monday.setDate(date.getDate() - dayOfWeek + 1);
    monday.setHours(0, 0, 0, 0);

    if (!currentWeekStart || monday.getTime() !== currentWeekStart.getTime()) {
      if (currentWeek) weekly.push(currentWeek);
      currentWeek = {
        date: monday.toISOString().slice(0, 10),
        open: day.open,
        high: day.high,
        low: day.low,
        close: day.close,
        volume: day.volume ?? 0,
      };
      currentWeekStart = monday;
    } else {
      if (currentWeek) {
        currentWeek.high = Math.max(currentWeek.high, day.high);
        currentWeek.low = Math.min(currentWeek.low, day.low);
        currentWeek.close = day.close;
        currentWeek.volume = (currentWeek.volume ?? 0) + (day.volume ?? 0);
      }
    }
  }
  if (currentWeek) weekly.push(currentWeek);

  return weekly;
}

// ---------- 原子状态分类器 ----------

export function classifyWeeklyAtomic(
  macdWeekly: number,
  signalWeekly: number,
  price: number,
  ma20w: number,
  ma40w: number
): WeeklyAtomicState {
  if (macdWeekly > signalWeekly && price > ma20w && price > ma40w) {
    return 'gold_cross';
  }
  if (macdWeekly < signalWeekly && price < ma20w && price < ma40w) {
    return 'dead_cross';
  }
  if (price > ma20w) {
    return 'above_ma';
  }
  if (price < ma20w) {
    return 'below_ma';
  }
  return 'none';
}

export function classifyDailyAtomic(
  macdDaily: number,
  signalDaily: number
): DailyAtomicState {
  if (macdDaily > signalDaily) {
    return 'confirm_up';
  }
  if (macdDaily < signalDaily) {
    return 'confirm_down';
  }
  return 'none';
}

// ---------- 最终互斥分类 ----------

export function classifyTechnical(
  weeklyAtomic: WeeklyAtomicState,
  dailyAtomic: DailyAtomicState
): { finalClass: TechnicalClass; coefficient: number; executionMode: ExecutionMode } {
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

  return { finalClass, coefficient: coefficientMap[finalClass], executionMode };
}

// ---------- 完整技术指标计算 ----------

export function calculateTechnicalIndicators(
  dailyCloses: number[],
  dailyDates: string[],
  currentPrice: number
): TechnicalIndicators | null {
  if (dailyCloses.length < 60) {
    return null;
  }

  // 日线 MACD
  const macdDailyArr = calculateMACD(dailyCloses, 12, 26, 9);
  const macdDaily = macdDailyArr[macdDailyArr.length - 1];

  // 聚合为周线
  const dailyOHLC: OHLC[] = dailyDates.map((date, i) => ({
    date,
    open: dailyCloses[Math.max(0, i - 1)],
    high: Math.max(dailyCloses[i], dailyCloses[Math.max(0, i - 1)] || dailyCloses[i]),
    low: Math.min(dailyCloses[i], dailyCloses[Math.max(0, i - 1)] || dailyCloses[i]),
    close: dailyCloses[i],
  }));
  const weeklyOHLC = aggregateToWeekly(dailyOHLC);
  const weeklyCloses = weeklyOHLC.map((o) => o.close);

  // 周线 MACD
  const macdWeeklyArr = calculateMACD(weeklyCloses, 12, 26, 9);
  const macdWeekly = macdWeeklyArr[macdWeeklyArr.length - 1];

  // 周线 MA20, MA40
  const ma20wArr = calculateSMA(weeklyCloses, 20);
  const ma40wArr = calculateSMA(weeklyCloses, 40);
  const ma20w = ma20wArr[ma20wArr.length - 1] || currentPrice;
  const ma40w = ma40wArr[ma40wArr.length - 1] || currentPrice;

  // 原子状态
  const weeklyAtomic = classifyWeeklyAtomic(macdWeekly.macd, macdWeekly.signal, currentPrice, ma20w, ma40w);
  const dailyAtomic = classifyDailyAtomic(macdDaily.macd, macdDaily.signal);

  // 最终分类
  const { finalClass, coefficient, executionMode } = classifyTechnical(weeklyAtomic, dailyAtomic);

  return {
    macdDaily,
    macdWeekly,
    ma20w,
    ma40w,
    weeklyAtomic,
    dailyAtomic,
    finalClassification: finalClass,
    coefficient,
    executionMode,
  };
}

// ---------- 确定性 Mock K 线生成（用于无真实数据时的回退） ----------

export function generateMockKLine(
  etfCode: string,
  currentPrice: number,
  days = 120
): OHLC[] {
  // 使用 ETF code 作为种子，确保确定性
  let seed = 0;
  for (let i = 0; i < etfCode.length; i++) {
    seed = (seed * 31 + etfCode.charCodeAt(i)) | 0;
  }
  seed = Math.abs(seed);

  const random = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  const result: OHLC[] = [];
  // 从过去开始，逆推到当前价格
  const dates: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    // 跳过周末
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    dates.push(d.toISOString().slice(0, 10));
  }

  // 生成价格序列，确保最后一天接近 currentPrice
  const prices: number[] = [];
  const totalVolatility = 0.15; // 总波动 15%
  const trendBias = (random() - 0.5) * 0.1; // 趋势偏移

  let price = currentPrice * (1 - totalVolatility / 2);
  for (let i = 0; i < dates.length; i++) {
    const progress = i / dates.length;
    const targetPrice = currentPrice * (1 - totalVolatility / 2 + totalVolatility * progress + trendBias * progress);
    const noise = (random() - 0.5) * currentPrice * 0.025;
    price = price * 0.7 + (targetPrice + noise) * 0.3;
    prices.push(price);
  }

  // 调整最后一个价格精确等于 currentPrice
  if (prices.length > 0) {
    prices[prices.length - 1] = currentPrice;
  }

  for (let i = 0; i < dates.length; i++) {
    const close = prices[i];
    const prevClose = i > 0 ? prices[i - 1] : close;
    const open = prevClose;
    const high = Math.max(open, close) * (1 + random() * 0.01);
    const low = Math.min(open, close) * (1 - random() * 0.01);
    const volume = Math.round(1000000 + random() * 5000000);
    result.push({ date: dates[i], open, high, low, close, volume });
  }

  return result;
}
