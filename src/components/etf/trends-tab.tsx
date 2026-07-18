'use client';

import * as React from 'react';
import { useMemo, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardAction,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  TrendingUp,
  TrendingDown,
  Gauge,
  CandlestickChart,
  Layers,
  AlertTriangle,
  Database,
  Target,
  ArrowRight,
  ArrowDown,
  Info,
  BarChart3,
  Zap,
  ShieldAlert,
  CalendarDays,
  Percent,
  Coins,
} from 'lucide-react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RTooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
  BarChart,
} from 'recharts';
import {
  TechClassBadge,
  QualityStatusBadge,
  CategoryBadge,
  ExecutionModeBadge,
  RiskLevelBadge,
} from '@/components/etf/badges';
import {
  TECH_CLASS_LABELS,
  QUALITY_STATUS_LABELS,
  CATEGORY_LABELS,
  VALUATION_METHOD_LABELS,
  EXECUTION_MODE_LABELS,
} from '@/lib/v5/constants';
import {
  formatCurrency,
  formatYuan,
  formatPercent,
  formatRatio,
  formatNumber,
  formatDateTime,
} from '@/lib/format';
import type { DashboardData, EtfView, PerEtfResult } from '@/hooks/use-dashboard';

/* ========================================================================
 *  Helpers — deterministic mock data generation
 * ======================================================================*/

interface Candle {
  ts: number;
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
}

interface MACDPoint {
  date: string;
  dif: number;
  dea: number;
  hist: number;
}

// mulberry32 PRNG seeded from a string (ETF code) so the mock series is stable.
function seedFromString(s: string): () => number {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateMockOHLC(code: string, currentPrice: number, days = 30): Candle[] {
  const rand = seedFromString(code + '::ohlc');
  const out: Candle[] = [];
  // Start 4-9% below current price so the chart trends toward current.
  let price = currentPrice * (1 - (0.04 + rand() * 0.05));
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  for (let i = days - 1; i >= 0; i--) {
    const ts = now - i * dayMs;
    const open = price;
    const drift = (rand() - 0.48) * 0.028; // slight upward bias
    const close = Math.max(0.01, open * (1 + drift));
    const hi = Math.max(open, close) * (1 + rand() * 0.014);
    const lo = Math.min(open, close) * (1 - rand() * 0.014);
    const volume = Math.floor(5_000_000 + rand() * 25_000_000);
    const d = new Date(ts);
    out.push({
      ts,
      date: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      open,
      close,
      high: hi,
      low: lo,
      volume,
    });
    price = close;
  }
  // Force last close to currentPrice for visual continuity with the live quote.
  const adjust = currentPrice / out[out.length - 1].close;
  for (const c of out) {
    c.open *= adjust;
    c.close *= adjust;
    c.high *= adjust;
    c.low *= adjust;
  }
  for (let i = 1; i < out.length; i++) {
    out[i].open = out[i - 1].close;
  }
  return out;
}

function aggregateWeekly(daily: Candle[]): Candle[] {
  const weeks: Candle[] = [];
  for (let i = 0; i < daily.length; i += 5) {
    const chunk = daily.slice(i, i + 5);
    if (chunk.length === 0) continue;
    weeks.push({
      ts: chunk[0].ts,
      date: chunk[0].date,
      open: chunk[0].open,
      close: chunk[chunk.length - 1].close,
      high: Math.max(...chunk.map((c) => c.high)),
      low: Math.min(...chunk.map((c) => c.low)),
      volume: chunk.reduce((s, c) => s + c.volume, 0),
    });
  }
  return weeks;
}

function smaSeries(data: Candle[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      out.push(null);
      continue;
    }
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += data[j].close;
    out.push(s / period);
  }
  return out;
}

function computeMACD(data: Candle[]): MACDPoint[] {
  const ema = (period: number): number[] => {
    const k = 2 / (period + 1);
    const out: number[] = [];
    let prev = data[0]?.close ?? 0;
    data.forEach((c, i) => {
      if (i === 0) {
        out.push(prev);
        return;
      }
      prev = c.close * k + prev * (1 - k);
      out.push(prev);
    });
    return out;
  };
  const ema12 = ema(12);
  const ema26 = ema(26);
  const dif = ema12.map((v, i) => v - ema26[i]);
  const dea: number[] = [];
  const k = 2 / (9 + 1);
  let prev = dif[0] ?? 0;
  dif.forEach((v, i) => {
    if (i === 0) {
      dea.push(prev);
      return;
    }
    prev = v * k + prev * (1 - k);
    dea.push(prev);
  });
  return data.map((c, i) => ({
    date: c.date,
    dif: Number(dif[i].toFixed(4)),
    dea: Number(dea[i].toFixed(4)),
    hist: Number((2 * (dif[i] - dea[i])).toFixed(4)),
  }));
}

/* ========================================================================
 *  Small UI atoms
 * ======================================================================*/

function MetricRow({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ElementType;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        <span>{label}</span>
        {hint ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-3 w-3 cursor-help text-muted-foreground/70" />
            </TooltipTrigger>
            <TooltipContent>{hint}</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      <div className="font-mono text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

/* ========================================================================
 *  Candlestick shape for recharts Bar
 * ======================================================================*/

function CandlestickShape(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: Candle;
}) {
  const { x = 0, y = 0, width = 0, height = 0, payload } = props;
  if (!payload) return <g />;
  const { open, close, high, low } = payload;
  const range = high - low;
  if (range <= 0) return <g />;
  const pxPerUnit = height / range;
  const yHigh = y; // bar top is at the high value
  const yLow = y + height; // bar bottom is at the low value
  const yOpen = yHigh + (high - open) * pxPerUnit;
  const yClose = yHigh + (high - close) * pxPerUnit;
  const isUp = close >= open;
  const color = isUp ? '#10b981' : '#ef4444';
  const bodyTop = Math.min(yOpen, yClose);
  const bodyH = Math.max(1, Math.abs(yClose - yOpen));
  const cx = x + width / 2;
  const bodyW = Math.max(2, width * 0.7);
  const bodyX = x + (width - bodyW) / 2;
  return (
    <g>
      <line
        x1={cx}
        x2={cx}
        y1={yHigh}
        y2={yLow}
        stroke={color}
        strokeWidth={1}
        opacity={0.85}
      />
      <rect
        x={bodyX}
        y={bodyTop}
        width={bodyW}
        height={bodyH}
        fill={color}
        rx={1}
      />
    </g>
  );
}

/* ========================================================================
 *  Valuation gauge
 * ======================================================================*/

function valuationColor(pct: number | null | undefined, method: string): {
  bar: string;
  text: string;
  label: string;
} {
  if (pct == null || Number.isNaN(pct)) {
    return { bar: 'bg-muted-foreground', text: 'text-muted-foreground', label: '未知' };
  }
  // For dividend_reverse (low percentile = expensive, high dividend yield).
  const inverted = method === 'dividend_reverse';
  const effective = inverted ? 100 - pct : pct;
  if (effective >= 90) return { bar: 'bg-red-500', text: 'text-red-600', label: '极端高估' };
  if (effective >= 70) return { bar: 'bg-orange-500', text: 'text-orange-600', label: '偏高估' };
  if (effective >= 30) return { bar: 'bg-sky-500', text: 'text-sky-600', label: '中性区间' };
  return { bar: 'bg-emerald-500', text: 'text-emerald-600', label: '低估' };
}

/* ========================================================================
 *  Weekly atomic / daily atomic label maps
 * ======================================================================*/

const WEEKLY_ATOMIC_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  gold_cross: { label: '金叉', color: 'text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900', desc: '周线 MACD/DIF 上穿 DEA，趋势转强信号' },
  dead_cross: { label: '死叉', color: 'text-red-600 bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900', desc: '周线 MACD/DIF 下穿 DEA，趋势转弱信号' },
  above_ma: { label: '均线之上', color: 'text-sky-600 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900', desc: '周收盘价站上 20/40 周均线' },
  below_ma: { label: '均线之下', color: 'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900', desc: '周收盘价位于 20/40 周均线之下' },
  none: { label: '无信号', color: 'text-muted-foreground bg-muted/40 border-border', desc: '尚未形成有效信号' },
};

const DAILY_ATOMIC_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  confirm_up: { label: '日确认上行', color: 'text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900', desc: '日线出现确认上行的形态/量能' },
  confirm_down: { label: '日确认下行', color: 'text-red-600 bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900', desc: '日线出现确认下行的形态/量能' },
  none: { label: '无确认', color: 'text-muted-foreground bg-muted/40 border-border', desc: '日线未给出方向性确认' },
};

function flowLabel(map: Record<string, { label: string; color: string; desc: string }>, key: string | null | undefined) {
  if (!key) return map.none;
  return map[key] ?? { label: key, color: 'text-muted-foreground bg-muted/40 border-border', desc: '' };
}

/* ========================================================================
 *  Main component
 * ======================================================================*/

export function TrendsTab({ data }: { data: DashboardData }) {
  const etfs = data.etfs ?? [];
  const [selectedCode, setSelectedCode] = useState<string>(etfs[0]?.code ?? '');
  const [klineView, setKlineView] = useState<'daily' | 'weekly'>('daily');

  // Keep selection valid if the ETF list changes.
  React.useEffect(() => {
    if (etfs.length === 0) return;
    if (!etfs.some((e) => e.code === selectedCode)) {
      setSelectedCode(etfs[0].code);
    }
  }, [etfs, selectedCode]);

  const etf = useMemo(
    () => etfs.find((e) => e.code === selectedCode) ?? etfs[0],
    [etfs, selectedCode]
  );

  // Derive values safely (etf may be undefined until the list loads).
  const etfCode = etf?.code ?? '';
  const market = etf?.market ?? null;
  const priceYuan = market ? market.priceCents / 100 : 0;

  // Mock candlestick data — hooks must run unconditionally.
  const dailyCandles = useMemo(
    () => generateMockOHLC(etfCode, priceYuan || 1, 30),
    [etfCode, priceYuan]
  );
  const weeklyCandles = useMemo(() => aggregateWeekly(dailyCandles), [dailyCandles]);
  const candles = klineView === 'daily' ? dailyCandles : weeklyCandles;

  const ma20 = useMemo(() => smaSeries(candles, Math.min(20, candles.length)), [candles]);
  const ma40 = useMemo(() => smaSeries(candles, Math.min(40, candles.length)), [candles]);
  // For daily view we use 20/40 day; for weekly view we still render the same SMA periods on weekly data
  const chartData = candles.map((c, i) => ({
    ...c,
    ma20: ma20[i],
    ma40: ma40[i],
  }));

  const macdData = useMemo(() => computeMACD(candles), [candles]);
  const lastMacd = macdData[macdData.length - 1];

  // Per-ETF result from latest calculation
  const perEtfResult: PerEtfResult | undefined = useMemo(() => {
    if (!etfCode) return undefined;
    return data.latestCalculation?.result?.perEtf?.find((p) => p.etfCode === etfCode);
  }, [data.latestCalculation, etfCode]);

  if (!etf) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-16 text-center text-sm text-muted-foreground">
          暂无 ETF 数据
        </CardContent>
      </Card>
    );
  }

  const tech = etf.technical;

  // Show QDII/Dividend card?
  const showSpecialCard = etf.isQdii || etf.category === 'dividend';
  const qdiiBlocked =
    etf.isQdii &&
    market?.premiumPct != null &&
    market.premiumPct >= 3.0; // V5_DEFAULT_STRATEGY.qdiiPremiumBlock

  return (
    <div className="space-y-5">
      {/* === ETF Selector === */}
      <EtfSelector
        etfs={etfs}
        value={selectedCode}
        onChange={setSelectedCode}
        current={etf}
      />

        {/* === Row: Valuation | Price === */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ValuationCard etf={etf} />
          <PriceCard etf={etf} />
        </div>

        {/* === K-line / Technical Indicators (full width) === */}
        <KlineCard
          etf={etf}
          klineView={klineView}
          onViewChange={setKlineView}
          chartData={chartData}
          macdData={macdData}
          lastMacd={lastMacd}
          ma20Last={ma20[ma20.length - 1]}
          ma40Last={ma40[ma40.length - 1]}
        />

        {/* === Technical State Classification (full width) === */}
        <TechnicalStateCard etf={etf} />

        {/* === Row: Special Indicators (conditional) | Data Lineage === */}
        {showSpecialCard ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SpecialIndicatorsCard etf={etf} qdiiBlocked={qdiiBlocked} />
            <DataLineageCard etf={etf} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DataLineageCard etf={etf} />
            <Card className="border-dashed">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Layers className="h-4 w-4 text-muted-foreground" />
                  特殊指标
                </CardTitle>
                <CardDescription>该 ETF 类别暂无 QDII 溢价 / 红利反向指标</CardDescription>
              </CardHeader>
              <CardContent className="flex h-32 items-center justify-center text-xs text-muted-foreground">
                仅海外 QDII 与红利类 ETF 显示此卡片
              </CardContent>
            </Card>
          </div>
        )}

        {/* === Weekly Rule Hits (full width) === */}
        <WeeklyRuleHitsCard etf={etf} perEtfResult={perEtfResult} latestCalc={data.latestCalculation} />
      </div>
  );
}

/* ========================================================================
 *  Sub-component: ETF Selector
 * ======================================================================*/

function EtfSelector({
  etfs,
  value,
  onChange,
  current,
}: {
  etfs: EtfView[];
  value: string;
  onChange: (v: string) => void;
  current: EtfView;
}) {
  return (
    <Card className="overflow-hidden transition-shadow hover:shadow-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Target className="h-4 w-4 text-emerald-600" />
          选择 ETF
          <span className="text-xs font-normal text-muted-foreground">
            · 单标的趋势分析工作区
          </span>
        </CardTitle>
        <CardDescription>
          切换不同 ETF 查看其估值分位、技术形态、特殊指标与本周规则命中情况
        </CardDescription>
        <CardAction>
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger className="min-w-[260px]">
              <SelectValue placeholder="选择 ETF" />
            </SelectTrigger>
            <SelectContent>
              {etfs.map((e) => (
                <SelectItem key={e.code} value={e.code}>
                  <span className="font-mono">{e.code}</span>
                  <span className="text-muted-foreground">·</span>
                  <span>{e.name}</span>
                  <CategoryBadge category={e.category} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/10 to-sky-500/10 text-base font-bold text-emerald-700 dark:text-emerald-300">
            {current.name.slice(0, 1)}
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-lg font-semibold">{current.code}</span>
              <span className="text-lg font-semibold">{current.name}</span>
              <CategoryBadge category={current.category} />
              {current.isQdii ? (
                <Badge variant="outline" className="border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300">
                  QDII
                </Badge>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                目标占比
                <span className="ml-1 font-mono font-medium text-foreground">
                  {formatRatio(current.targetRatio)}
                </span>
              </span>
              <span>
                估值方法
                <span className="ml-1 font-medium text-foreground">
                  {VALUATION_METHOD_LABELS[current.valuationMethod] ?? current.valuationMethod}
                </span>
              </span>
              <span>
                最小手数
                <span className="ml-1 font-mono font-medium text-foreground">
                  {formatNumber(current.lotSize)}
                </span>
              </span>
              {current.underlyingIndex ? (
                <span>
                  跟踪指数
                  <span className="ml-1 font-mono font-medium text-foreground">
                    {current.underlyingIndex}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ========================================================================
 *  Sub-component: Valuation & Sample Window card
 * ======================================================================*/

function ValuationCard({ etf }: { etf: EtfView }) {
  const market = etf.market;
  const pct = market?.valuationPct ?? null;
  const method = etf.valuationMethod;
  const { bar, text, label } = valuationColor(pct, method);
  const methodLabel = VALUATION_METHOD_LABELS[method] ?? method;
  const isInverted = method === 'dividend_reverse';

  // Sample window: derive a synthetic look-back range (mock for display).
  const sampleStart = '近 5 年';
  const sampleEnd = market?.asOf ? formatDateTime(market.asOf) : '-';

  return (
    <Card className="transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Gauge className="h-4 w-4 text-sky-600" />
          估值分位 · 样本窗口
        </CardTitle>
        <CardDescription>当前价格在历史样本区间的相对位置</CardDescription>
        <CardAction>
          <Badge variant="outline" className="font-mono">
            {methodLabel}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Gauge */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums">
                {pct != null ? `${pct.toFixed(1)}%` : '—'}
              </span>
              <span className={`text-xs font-medium ${text}`}>{label}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {isInverted ? '红利反向：高分位=便宜' : '正向：高分位=贵'}
            </div>
          </div>
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-red-500 opacity-25" />
          <div className="relative -mt-3.5 h-2.5 w-full">
            <Progress
              value={pct ?? 0}
              className="h-2.5 bg-transparent [&>div]:bg-transparent"
            />
            {/* Position marker */}
            {pct != null ? (
              <div
                className="absolute top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-foreground shadow"
                style={{ left: `calc(${Math.min(100, Math.max(0, pct))}% - 2px)` }}
              />
            ) : null}
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>0% · 历史最低</span>
            <span>50%</span>
            <span>100% · 历史最高</span>
          </div>
        </div>

        <Separator />

        {/* Valuation metrics */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <MetricRow
            label="PE TTM"
            value={market?.peTtm != null ? market.peTtm.toFixed(2) : '—'}
            icon={BarChart3}
            hint="滚动 12 个月市盈率，仅 A 股宽基 / 科技类显示"
          />
          <MetricRow
            label="PB"
            value={market?.pb != null ? market.pb.toFixed(2) : '—'}
            icon={BarChart3}
            hint="市净率"
          />
          <MetricRow
            label="股息率"
            value={
              market?.dividendYield != null
                ? formatPercent(market.dividendYield)
                : '—'
            }
            icon={Coins}
            hint="近 12 个月现金分红 / 当前市值"
          />
          <MetricRow
            label="溢价率"
            value={
              market?.premiumPct != null
                ? formatPercent(market.premiumPct)
                : '—'
            }
            icon={Percent}
            hint="QDII 现价相对基金净值 NAV 的溢价百分比"
          />
        </div>

        <Separator />

        {/* Sample window */}
        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" />
            样本窗口
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{sampleStart}</span>
            <ArrowRight className="h-3 w-3 text-muted-foreground" />
            <span className="font-mono font-medium">{sampleEnd}</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            数据源：<span className="font-mono">{market?.source ?? '—'}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ========================================================================
 *  Sub-component: Price & Change card
 * ======================================================================*/

function PriceCard({ etf }: { etf: EtfView }) {
  const market = etf.market;
  if (!market) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            行情 · 涨跌
          </CardTitle>
        </CardHeader>
        <CardContent className="py-8 text-sm text-muted-foreground">暂无行情数据</CardContent>
      </Card>
    );
  }

  const priceYuan = market.priceCents / 100;
  const prevYuan = market.prevCloseCents / 100;
  const changeYuan = priceYuan - prevYuan;
  const changePct = market.changePct;
  const isUp = changeYuan >= 0;
  const colorCls = isUp ? 'text-emerald-600' : 'text-red-600';
  const bgCls = isUp
    ? 'bg-emerald-50 dark:bg-emerald-950/30'
    : 'bg-red-50 dark:bg-red-950/30';
  const Icon = isUp ? TrendingUp : TrendingDown;

  return (
    <Card className="transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <TrendingUp className="h-4 w-4 text-emerald-600" />
          行情 · 涨跌
        </CardTitle>
        <CardDescription>实时价格与前收对比</CardDescription>
        <CardAction>
          <QualityStatusBadge status={market.qualityStatus} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className={`rounded-xl ${bgCls} p-4`}>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                现价
              </div>
              <div className={`mt-0.5 font-mono text-4xl font-bold tabular-nums ${colorCls}`}>
                {priceYuan.toFixed(3)}
              </div>
            </div>
            <div className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 ${colorCls} bg-background/70`}>
              <Icon className="h-4 w-4" />
              <span className="font-mono text-sm font-semibold tabular-nums">
                {isUp ? '+' : ''}
                {changeYuan.toFixed(3)}
              </span>
              <span className="font-mono text-xs">
                ({isUp ? '+' : ''}
                {formatPercent(changePct)})
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border/60 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">前收盘</div>
            <div className="mt-0.5 font-mono text-sm font-medium tabular-nums">
              {prevYuan.toFixed(3)}
            </div>
          </div>
          <div className="rounded-lg border border-border/60 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">数据时点</div>
            <div className="mt-0.5 font-mono text-xs font-medium">
              {market.asOf ? formatDateTime(market.asOf) : '—'}
            </div>
          </div>
        </div>

        <Separator />

        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <MetricRow
            label="PE TTM"
            value={market.peTtm != null ? market.peTtm.toFixed(2) : '—'}
            icon={BarChart3}
          />
          <MetricRow
            label="PB"
            value={market.pb != null ? market.pb.toFixed(2) : '—'}
            icon={BarChart3}
          />
          <MetricRow
            label="股息率"
            value={
              market.dividendYield != null
                ? formatPercent(market.dividendYield)
                : '—'
            }
            icon={Coins}
          />
          <MetricRow
            label="溢价率"
            value={
              market.premiumPct != null
                ? formatPercent(market.premiumPct)
                : '—'
            }
            icon={Percent}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ========================================================================
 *  Sub-component: K-line / Technical Indicators card
 * ======================================================================*/

interface KlineCardProps {
  etf: EtfView;
  klineView: 'daily' | 'weekly';
  onViewChange: (v: 'daily' | 'weekly') => void;
  chartData: (Candle & { ma20: number | null; ma40: number | null })[];
  macdData: MACDPoint[];
  lastMacd: MACDPoint | undefined;
  ma20Last: number | null;
  ma40Last: number | null;
}

function KlineCard({
  etf,
  klineView,
  onViewChange,
  chartData,
  macdData,
  lastMacd,
  ma20Last,
  ma40Last,
}: KlineCardProps) {
  const [showMA20, setShowMA20] = React.useState(true);
  const [showMA40, setShowMA40] = React.useState(true);

  const prices = chartData.flatMap((c) => [c.low, c.high]);
  const yMin = Math.min(...prices) * 0.99;
  const yMax = Math.max(...prices) * 1.01;

  return (
    <Card className="transition-all duration-200 hover:shadow-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <CandlestickChart className="h-4 w-4 text-purple-600" />
          K 线 · 技术指标
          <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
            {etf.code}
          </span>
        </CardTitle>
        <CardDescription>近 30 日 / 6 周 OHLC · MACD · 均线</CardDescription>
        <CardAction>
          <Tabs value={klineView} onValueChange={(v) => onViewChange(v as 'daily' | 'weekly')}>
            <TabsList className="h-8">
              <TabsTrigger value="daily" className="text-xs">
                日 K
              </TabsTrigger>
              <TabsTrigger value="weekly" className="text-xs">
                周 K
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Price + candlestick chart */}
        <div className="rounded-lg border border-border/60 p-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
            <div className="flex items-center gap-3 text-[11px]">
              <button
                onClick={() => setShowMA20((v) => !v)}
                className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-colors ${
                  showMA20 ? 'text-amber-600' : 'text-muted-foreground/50'
                }`}
              >
                <span className="inline-block h-0.5 w-3 bg-amber-500" />
                MA20
                <span className="font-mono font-medium">
                  {ma20Last != null ? ma20Last.toFixed(3) : '—'}
                </span>
              </button>
              <button
                onClick={() => setShowMA40((v) => !v)}
                className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-colors ${
                  showMA40 ? 'text-purple-600' : 'text-muted-foreground/50'
                }`}
              >
                <span className="inline-block h-0.5 w-3 bg-purple-500" />
                MA40
                <span className="font-mono font-medium">
                  {ma40Last != null ? ma40Last.toFixed(3) : '—'}
                </span>
              </button>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" />
                阳线
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm bg-red-500" />
                阴线
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={{ stroke: 'hsl(var(--border))' }}
                  minTickGap={20}
                />
                <YAxis
                  domain={[yMin, yMax]}
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v: number) => v.toFixed(2)}
                  orientation="right"
                />
                <RTooltip
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: 'hsl(var(--muted-foreground))' }}
                  formatter={(value: number | string, name: string) => {
                    if (typeof value !== 'number') return [value, name];
                    return [value.toFixed(3), name];
                  }}
                />
                <Bar
                  dataKey={['low', 'high'] as unknown as string}
                  isAnimationActive={false}
                  shape={<CandlestickShape />}
                />
                {showMA20 ? (
                  <Line
                    type="monotone"
                    dataKey="ma20"
                    name="MA20"
                    stroke="#f59e0b"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                ) : null}
                {showMA40 ? (
                  <Line
                    type="monotone"
                    dataKey="ma40"
                    name="MA40"
                    stroke="#a855f7"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                ) : null}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* MACD chart */}
        <div className="rounded-lg border border-border/60 p-2">
          <div className="mb-2 flex items-center justify-between px-2 text-[11px]">
            <span className="font-semibold text-muted-foreground">MACD</span>
            <div className="flex items-center gap-3 font-mono">
              <span className="text-sky-600">
                DIF <span className="font-medium">{lastMacd?.dif.toFixed(3) ?? '—'}</span>
              </span>
              <span className="text-orange-600">
                DEA <span className="font-medium">{lastMacd?.dea.toFixed(3) ?? '—'}</span>
              </span>
              <span
                className={
                  lastMacd && lastMacd.hist >= 0
                    ? 'text-emerald-600'
                    : 'text-red-600'
                }
              >
                HIST <span className="font-medium">{lastMacd?.hist.toFixed(3) ?? '—'}</span>
              </span>
            </div>
          </div>
          <div className="h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={macdData}
                margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={{ stroke: 'hsl(var(--border))' }}
                  minTickGap={20}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                  orientation="right"
                />
                <RTooltip
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: number | string, name: string) => {
                    if (typeof value !== 'number') return [value, name];
                    return [value.toFixed(4), name];
                  }}
                />
                <ReferenceLine y={0} stroke="hsl(var(--border))" />
                <Bar dataKey="hist" name="HIST" radius={[1, 1, 0, 0]}>
                  {macdData.map((d, i) => (
                    <Cell key={i} fill={d.hist >= 0 ? '#10b981' : '#ef4444'} fillOpacity={0.75} />
                  ))}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="dif"
                  name="DIF"
                  stroke="#0ea5e9"
                  strokeWidth={1.2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="dea"
                  name="DEA"
                  stroke="#f97316"
                  strokeWidth={1.2}
                  dot={false}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Mock atomic indicators summary */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <IndicatorChip
            label="日 MACD"
            value={
              lastMacd
                ? lastMacd.hist >= 0
                  ? '红柱'
                  : '绿柱'
                : '—'
            }
            tone={lastMacd && lastMacd.hist >= 0 ? 'up' : 'down'}
          />
          <IndicatorChip
            label="MA20 趋势"
            value={ma20Last ? '运行中' : '—'}
            tone={ma20Last ? 'neutral' : 'muted'}
          />
          <IndicatorChip
            label="MA40 趋势"
            value={ma40Last ? '运行中' : '—'}
            tone={ma40Last ? 'neutral' : 'muted'}
          />
          <IndicatorChip
            label="周期"
            value={klineView === 'daily' ? '日 K · 30D' : '周 K · 6W'}
            tone="neutral"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function IndicatorChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'up' | 'down' | 'neutral' | 'muted';
}) {
  const toneCls =
    tone === 'up'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300'
      : tone === 'down'
      ? 'text-red-700 bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300'
      : tone === 'muted'
      ? 'text-muted-foreground bg-muted/40 border-border'
      : 'text-sky-700 bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900 dark:text-sky-300';
  return (
    <div className={`rounded-lg border px-2.5 py-1.5 ${toneCls}`}>
      <div className="text-[10px] uppercase tracking-wider opacity-80">{label}</div>
      <div className="mt-0.5 font-mono text-xs font-semibold">{value}</div>
    </div>
  );
}

/* ========================================================================
 *  Sub-component: Technical State Classification card
 * ======================================================================*/

function TechnicalStateCard({ etf }: { etf: EtfView }) {
  const tech = etf.technical;
  const weeklyCfg = flowLabel(WEEKLY_ATOMIC_LABELS, tech?.weeklyAtomic);
  const dailyCfg = flowLabel(DAILY_ATOMIC_LABELS, tech?.dailyAtomic);

  return (
    <Card className="transition-all duration-200 hover:shadow-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Layers className="h-4 w-4 text-indigo-600" />
          技术面状态分类
        </CardTitle>
        <CardDescription>
          周线原子态 + 日线原子态 → 最终分类 → 技术系数 → 执行模式
        </CardDescription>
        <CardAction>
          {tech?.finalClassification ? (
            <TechClassBadge cls={tech.finalClassification} />
          ) : (
            <Badge variant="outline">未计算</Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Visual flow diagram */}
        <div className="overflow-x-auto">
          <div className="flex min-w-[640px] items-stretch gap-2">
            {/* Weekly atomic */}
            <FlowNode
              title="周线原子态"
              badge={
                <Badge variant="outline" className={weeklyCfg.color}>
                  {weeklyCfg.label}
                </Badge>
              }
              hint={weeklyCfg.desc}
              tone="weekly"
            />
            <FlowArrow />
            {/* Daily atomic */}
            <FlowNode
              title="日线原子态"
              badge={
                <Badge variant="outline" className={dailyCfg.color}>
                  {dailyCfg.label}
                </Badge>
              }
              hint={dailyCfg.desc}
              tone="daily"
            />
            <FlowArrow />
            {/* Final classification */}
            <FlowNode
              title="最终分类"
              badge={
                tech?.finalClassification ? (
                  <TechClassBadge cls={tech.finalClassification} />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )
              }
              hint="基于周线+日线原子态交叉组合得到的技术面综合判定"
              tone="final"
            />
            <FlowArrow />
            {/* Coefficient */}
            <FlowNode
              title="技术系数"
              badge={
                <span className="font-mono text-base font-bold text-indigo-600 dark:text-indigo-400">
                  {tech?.coefficient != null ? `${tech.coefficient.toFixed(1)}×` : '—'}
                </span>
              }
              hint="基于最终分类查表得到，乘到本周加仓金额上"
              tone="coef"
            />
            <FlowArrow />
            {/* Execution mode */}
            <FlowNode
              title="执行模式"
              badge={
                tech?.executionMode ? (
                  <ExecutionModeBadge mode={tech.executionMode} />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )
              }
              hint={
                tech?.executionMode
                  ? EXECUTION_MODE_LABELS[tech.executionMode]?.desc
                  : ''
              }
              tone="exec"
            />
          </div>
        </div>

        <Separator />

        {/* Atomic state detail grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <AtomicDetailBlock
            title="周线原子态"
            value={weeklyCfg.label}
            desc={weeklyCfg.desc}
            tone="weekly"
          />
          <AtomicDetailBlock
            title="日线原子态"
            value={dailyCfg.label}
            desc={dailyCfg.desc}
            tone="daily"
          />
          <AtomicDetailBlock
            title="本周键"
            value={tech?.weekKey ?? '—'}
            desc="技术指标计算所归属的 ISO 周键（YYYY-Www）"
            tone="week"
            mono
          />
        </div>

        <div className="rounded-lg border border-indigo-200/60 bg-indigo-50/50 px-3 py-2.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <div className="space-y-1 text-muted-foreground">
              <div>
                最终分类将影响{' '}
                <span className="font-medium text-foreground">
                  技术系数
                </span>{' '}
                与{' '}
                <span className="font-medium text-foreground">执行模式</span>
                ，进而决定本周该 ETF 的加仓倍率与执行节奏。
              </div>
              {tech?.executionMode ? (
                <div className="text-foreground">
                  当前模式：
                  <span className="font-medium">
                    {EXECUTION_MODE_LABELS[tech.executionMode]?.label}
                  </span>{' '}
                  — {EXECUTION_MODE_LABELS[tech.executionMode]?.desc}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function FlowNode({
  title,
  badge,
  hint,
  tone,
}: {
  title: string;
  badge: React.ReactNode;
  hint?: string;
  tone: 'weekly' | 'daily' | 'final' | 'coef' | 'exec';
}) {
  const toneRing =
    tone === 'weekly'
      ? 'ring-emerald-200 dark:ring-emerald-900/60'
      : tone === 'daily'
      ? 'ring-sky-200 dark:ring-sky-900/60'
      : tone === 'final'
      ? 'ring-indigo-200 dark:ring-indigo-900/60'
      : tone === 'coef'
      ? 'ring-purple-200 dark:ring-purple-900/60'
      : 'ring-amber-200 dark:ring-amber-900/60';
  const titleColor =
    tone === 'weekly'
      ? 'text-emerald-700 dark:text-emerald-300'
      : tone === 'daily'
      ? 'text-sky-700 dark:text-sky-300'
      : tone === 'final'
      ? 'text-indigo-700 dark:text-indigo-300'
      : tone === 'coef'
      ? 'text-purple-700 dark:text-purple-300'
      : 'text-amber-700 dark:text-amber-300';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className={`flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card/60 px-3 py-3 ring-1 ${toneRing} transition-all hover:-translate-y-0.5 hover:shadow-sm cursor-default`}
        >
          <div className={`text-[10px] font-semibold uppercase tracking-wider ${titleColor}`}>
            {title}
          </div>
          <div className="flex min-h-[28px] items-center">{badge}</div>
        </div>
      </TooltipTrigger>
      {hint ? (
        <TooltipContent className="max-w-[220px] text-center text-xs">
          {hint}
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}

function FlowArrow() {
  return (
    <div className="flex items-center justify-center px-0.5 text-muted-foreground/60">
      <ArrowRight className="hidden h-4 w-4 sm:block" />
      <ArrowDown className="h-4 w-4 sm:hidden" />
    </div>
  );
}

function AtomicDetailBlock({
  title,
  value,
  desc,
  tone,
  mono,
}: {
  title: string;
  value: string;
  desc?: string;
  tone: 'weekly' | 'daily' | 'week';
  mono?: boolean;
}) {
  const accent =
    tone === 'weekly'
      ? 'border-l-emerald-400'
      : tone === 'daily'
      ? 'border-l-sky-400'
      : 'border-l-slate-400';
  return (
    <div className={`rounded-lg border border-border/60 border-l-4 ${accent} bg-muted/30 px-3 py-2`}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <div className={`mt-0.5 text-sm font-semibold ${mono ? 'font-mono' : ''}`}>
        {value}
      </div>
      {desc ? (
        <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          {desc}
        </div>
      ) : null}
    </div>
  );
}

/* ========================================================================
 *  Sub-component: QDII Premium / Dividend Special Indicators
 * ======================================================================*/

function SpecialIndicatorsCard({
  etf,
  qdiiBlocked,
}: {
  etf: EtfView;
  qdiiBlocked: boolean;
}) {
  const market = etf.market;
  if (!market) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">特殊指标</CardTitle>
        </CardHeader>
        <CardContent className="py-8 text-sm text-muted-foreground">暂无行情数据</CardContent>
      </Card>
    );
  }

  const isQdii = etf.isQdii;
  const isDividend = etf.category === 'dividend';
  const premium = market.premiumPct;
  const navPremium = market.navPremiumPct;
  const blockThreshold = 3.0;
  const avgThreshold = 2.5;

  return (
    <Card
      className={`transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 ${
        qdiiBlocked ? 'border-red-300 dark:border-red-900/60' : ''
      }`}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldAlert className={`h-4 w-4 ${qdiiBlocked ? 'text-red-600' : 'text-amber-600'}`} />
          {isQdii ? 'QDII 溢价' : '红利反向'}特殊指标
        </CardTitle>
        <CardDescription>
          {isQdii
            ? 'QDII 类别需监控二级市场溢价，超过 3% 触发单笔阻断'
            : '红利类需监控股息率与反向分位，分位过低触发软风控'}
        </CardDescription>
        <CardAction>
          {qdiiBlocked ? (
            <Badge variant="destructive" className="gap-1">
              <AlertTriangle className="h-3 w-3" />
              阻断
            </Badge>
          ) : (
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              正常
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {isQdii ? (
          <>
            {/* Premium gauge */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">当前溢价率</span>
                <span
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    qdiiBlocked
                      ? 'text-red-600'
                      : premium != null && premium >= avgThreshold
                      ? 'text-amber-600'
                      : 'text-emerald-600'
                  }`}
                >
                  {premium != null ? formatPercent(premium) : '—'}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${
                    qdiiBlocked
                      ? 'bg-red-500'
                      : premium != null && premium >= avgThreshold
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(0, ((premium ?? 0) / 6) * 100))}%`,
                  }}
                />
                {/* Threshold marker at 3% */}
                <div
                  className="absolute top-0 h-full w-0.5 bg-red-600/70"
                  style={{ left: `${(blockThreshold / 6) * 100}%` }}
                  title={`单笔阻断阈值 ${blockThreshold}%`}
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>0%</span>
                <span className="text-red-600">| {blockThreshold}% 阻断</span>
                <span>6%+</span>
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-1 gap-x-4 gap-y-1">
              <MetricRow
                label="NAV 溢价"
                value={
                  navPremium != null ? formatPercent(navPremium) : '—'
                }
                icon={Percent}
                hint="二级市场价格相对基金参考净值的溢价"
              />
              <MetricRow
                label="单笔阻断阈值"
                value={formatPercent(blockThreshold)}
                icon={ShieldAlert}
                hint="溢价率超过此值时，本周该 ETF 加仓挂起到 QDII 挂起池"
              />
              <MetricRow
                label="均值阻断阈值"
                value={formatPercent(avgThreshold)}
                icon={ShieldAlert}
                hint="连续 3 日平均溢价超过此值时触发均值阻断"
              />
              <MetricRow
                label="底层指数"
                value={etf.underlyingIndex ?? '—'}
                icon={Target}
              />
            </div>

            {qdiiBlocked ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  当前溢价率 <span className="font-mono font-semibold">{formatPercent(premium ?? 0)}</span>{' '}
                  已超过单笔阻断阈值，本周加仓金额将转入 QDII 挂起池，待溢价回落后按释放计划执行。
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">当前股息率</span>
                <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600">
                  {market.dividendYield != null
                    ? formatPercent(market.dividendYield)
                    : '—'}
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
                {/* For dividend, higher yield = cheaper = better; gauge from 0 to 8% */}
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{
                    width: `${Math.min(100, ((market.dividendYield ?? 0) / 8) * 100)}%`,
                  }}
                />
                <div
                  className="absolute top-0 h-full w-0.5 bg-amber-600/70"
                  style={{ left: `${(4.5 / 8) * 100}%` }}
                  title="软风控关注线 4.5%"
                />
                <div
                  className="absolute top-0 h-full w-0.5 bg-red-600/70"
                  style={{ left: `${(5.5 / 8) * 100}%` }}
                  title="软停止线 5.5%"
                />
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>0%</span>
                <span className="text-amber-600">| 4.5% 关注</span>
                <span className="text-red-600">| 5.5% 停止</span>
                <span>8%+</span>
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-1 gap-x-4 gap-y-1">
              <MetricRow
                label="反向分位"
                value={
                  market.valuationPct != null
                    ? `${market.valuationPct.toFixed(1)}%`
                    : '—'
                }
                icon={Gauge}
                hint="股息率分位反转：高分位表示股息率历史偏高、价格偏低"
              />
              <MetricRow
                label="PB"
                value={market.pb != null ? market.pb.toFixed(2) : '—'}
                icon={BarChart3}
              />
              <MetricRow
                label="底层指数"
                value={etf.underlyingIndex ?? '—'}
                icon={Target}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ========================================================================
 *  Sub-component: Data Lineage card
 * ======================================================================*/

function DataLineageCard({ etf }: { etf: EtfView }) {
  const market = etf.market;
  const tech = etf.technical;
  const holding = etf.holding;
  const isDegraded =
    market?.qualityStatus === 'degraded' ||
    market?.qualityStatus === 'stale' ||
    market?.qualityStatus === 'conflict';
  const isProxy = market?.source !== 'akshare';

  return (
    <Card className="transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Database className="h-4 w-4 text-slate-600" />
          数据血缘
        </CardTitle>
        <CardDescription>每条数据的来源、时点与质量状态</CardDescription>
        <CardAction>
          {market ? <QualityStatusBadge status={market.qualityStatus} /> : null}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        <LineageRow
          label="行情数据"
          source={market?.source ?? '—'}
          asOf={market?.asOf}
          status={market?.qualityStatus}
          reason={market?.qualityReason}
        />
        <Separator />
        <LineageRow
          label="技术指标"
          source={tech ? 'engine::technical' : '—'}
          asOf={tech ? `${tech.weekKey}` : undefined}
          status={tech?.finalClassification ? 'valid' : 'missing'}
          reason={tech?.finalClassification ? undefined : '尚未计算技术面分类'}
        />
        <Separator />
        <LineageRow
          label="持仓快照"
          source={holding?.source ?? '—'}
          asOf={holding?.confirmedAt}
          status={holding ? 'valid' : 'missing'}
          reason={holding ? undefined : '该 ETF 当前无持仓'}
        />

        {isProxy ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              当前使用{' '}
              <span className="font-mono font-semibold">{market?.source}</span>{' '}
              作为行情数据源，可能存在延迟或代理数据，请关注数据时点。
            </span>
          </div>
        ) : null}

        {isDegraded && market?.qualityReason ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              质量降级原因：
              <span className="ml-1 font-medium">{market.qualityReason}</span>
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function LineageRow({
  label,
  source,
  asOf,
  status,
  reason,
}: {
  label: string;
  source: string;
  asOf?: string | null;
  status?: string | null;
  reason?: string | null;
}) {
  const cfg = status ? QUALITY_STATUS_LABELS[status] ?? { label: status, color: 'text-muted-foreground' } : null;
  const isBad =
    status === 'degraded' || status === 'stale' || status === 'conflict' || status === 'missing';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {cfg ? (
          <Badge variant="outline" className={cfg.color}>
            {cfg.label}
          </Badge>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
            数据源
          </span>
          <span className="font-mono">{source}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
            时点 / 周键
          </span>
          <span className="font-mono">
            {asOf ? (asOf.includes('T') || isDateTimeString(asOf) ? formatDateTime(asOf) : asOf) : '—'}
          </span>
        </div>
      </div>
      {reason && isBad ? (
        <div className="text-[11px] text-red-600 dark:text-red-400">{reason}</div>
      ) : null}
    </div>
  );
}

// helper: detect ISO date-time string (with both date and time components)
function isDateTimeString(s: string) {
  return s.includes('-') && s.includes(':');
}

/* ========================================================================
 *  Sub-component: Weekly Rule Hits card
 * ======================================================================*/

function WeeklyRuleHitsCard({
  etf,
  perEtfResult,
  latestCalc,
}: {
  etf: EtfView;
  perEtfResult?: PerEtfResult;
  latestCalc: DashboardData['latestCalculation'];
}) {
  return (
    <Card className="transition-all duration-200 hover:shadow-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Zap className="h-4 w-4 text-amber-600" />
          本周规则命中 · 该 ETF
        </CardTitle>
        <CardDescription>
          {latestCalc
            ? `周键 ${latestCalc.weekKey} · trace ${latestCalc.traceId.slice(0, 12)}…`
            : '尚未运行周度计算'}
        </CardDescription>
        <CardAction>
          {perEtfResult ? (
            <RiskLevelBadge level={perEtfResult.riskLevel} />
          ) : (
            <Badge variant="outline">无结果</Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent>
        {!perEtfResult ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <CalendarDays className="h-8 w-8 opacity-40" />
            <span>最新一次计算结果中未包含该 ETF 的命中信息</span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Risk level + reason */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    风险等级
                  </span>
                  <RiskLevelBadge level={perEtfResult.riskLevel} />
                </div>
                {perEtfResult.riskReason ? (
                  <div className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    {perEtfResult.riskReason}
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11px] text-muted-foreground">
                    无风控原因 · 正常状态
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    执行模式
                  </span>
                  <ExecutionModeBadge mode={perEtfResult.executionMode} />
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <div className="text-muted-foreground">技术分类</div>
                    <div className="mt-0.5">
                      <TechClassBadge cls={perEtfResult.technicalClass} />
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">技术系数</div>
                    <div className="mt-0.5 font-mono font-semibold text-purple-600 dark:text-purple-400">
                      {perEtfResult.technicalCoefficient.toFixed(1)}×
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Amount breakdown */}
            <div className="rounded-lg border border-border/60">
              <div className="grid grid-cols-2 gap-px bg-border/60 sm:grid-cols-4">
                <AmountCell
                  label="基础仓金额"
                  cents={perEtfResult.basicAmountCents}
                  tone="sky"
                />
                <AmountCell
                  label="增强仓金额"
                  cents={perEtfResult.enhancedAmountCents}
                  tone="emerald"
                />
                <AmountCell
                  label="释放池金额"
                  cents={perEtfResult.releaseAmountCents}
                  tone="purple"
                />
                <AmountCell
                  label="挂起金额"
                  cents={perEtfResult.suspendedCents}
                  tone={perEtfResult.suspendedCents > 0 ? 'amber' : 'muted'}
                />
              </div>
              <div className="bg-card px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    本周总买入金额
                  </span>
                  <span className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(perEtfResult.totalBuyCents)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    计划股数
                    <span className="ml-1 font-mono font-medium text-foreground">
                      {formatNumber(perEtfResult.plannedShares)} 股
                    </span>
                  </span>
                  <span>
                    目标 / 当前持仓
                    <span className="ml-1 font-mono font-medium text-foreground">
                      {formatCurrency(perEtfResult.targetValueCents)} /{' '}
                      {formatCurrency(perEtfResult.currentValueCents)}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Gap bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">目标 - 当前 持仓缺口</span>
                <span
                  className={`font-mono font-semibold ${
                    perEtfResult.gapCents > 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {perEtfResult.gapCents >= 0 ? '+' : ''}
                  {formatCurrency(perEtfResult.gapCents)}
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${
                    perEtfResult.gapCents >= 0 ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        2,
                        (perEtfResult.targetValueCents > 0
                          ? Math.abs(perEtfResult.gapCents / perEtfResult.targetValueCents) * 100
                          : 0)
                      )
                    )}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-muted-foreground">
                合成价值（含挂起）：
                <span className="ml-1 font-mono font-medium text-foreground">
                  {formatCurrency(perEtfResult.syntheticValueCents)}
                </span>
              </div>
            </div>

            {/* Quality status footer */}
            <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-xs">
              <span className="text-muted-foreground">数据质量</span>
              <QualityStatusBadge status={perEtfResult.qualityStatus} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AmountCell({
  label,
  cents,
  tone,
}: {
  label: string;
  cents: number;
  tone: 'sky' | 'emerald' | 'purple' | 'amber' | 'muted';
}) {
  const toneCls =
    tone === 'sky'
      ? 'bg-sky-50/60 dark:bg-sky-950/20'
      : tone === 'emerald'
      ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
      : tone === 'purple'
      ? 'bg-purple-50/60 dark:bg-purple-950/20'
      : tone === 'amber'
      ? 'bg-amber-50/60 dark:bg-amber-950/20'
      : 'bg-muted/40';
  const textCls =
    tone === 'amber'
      ? 'text-amber-700 dark:text-amber-300'
      : tone === 'muted'
      ? 'text-muted-foreground'
      : 'text-foreground';
  return (
    <div className={`px-3 py-2 ${toneCls}`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className={`mt-0.5 font-mono text-sm font-semibold ${textCls}`}>
        {formatCurrency(cents)}
      </div>
    </div>
  );
}
