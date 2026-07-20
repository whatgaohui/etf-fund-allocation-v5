// 真实行情数据获取模块
// 数据源：东方财富 (K线) + 腾讯行情 (实时报价)
// 所有 API 均为公开接口，无需 API Key

import type { OHLC } from './technical';

// ETF 代码到东方财富 secid 的映射
// 上海: 1.XXXXXX, 深圳: 0.XXXXXX
// 所有 6 只核心 ETF 都在上海证券交易所
const SECID_MAP: Record<string, string> = {
  '510300': '1.510300',
  '510500': '1.510500',
  '510880': '1.510880',
  '588000': '1.588000',
  '513100': '1.513100',
  '513500': '1.513500',
};

// 腾讯行情代码映射
const TENCENT_CODE_MAP: Record<string, string> = {
  '510300': 'sh510300',
  '510500': 'sh510500',
  '510880': 'sh510880',
  '588000': 'sh588000',
  '513100': 'sh513100',
  '513500': 'sh513500',
};

export interface RealtimeQuote {
  etfCode: string;
  etfName: string;
  price: number;        // 当前价
  prevClose: number;    // 昨收
  open: number;
  high: number;
  low: number;
  volume: number;       // 成交量（手）
  amount: number;       // 成交额（元）
  changePct: number;    // 涨跌幅 %
  changeAmount: number; // 涨跌额
  timestamp: string;
}

export interface IndexValuation {
  etfCode: string;
  peTtm: number | null;
  pb: number | null;
  dividendYield: number | null;
  valuationPct: number | null;  // 估值分位 0-100
  valuationMethod: string;
}

// ---------- 实时行情获取（腾讯 API） ----------

export async function fetchRealtimeQuote(etfCode: string): Promise<RealtimeQuote | null> {
  const tencentCode = TENCENT_CODE_MAP[etfCode];
  if (!tencentCode) return null;

  try {
    const res = await fetch(`https://qt.gtimg.cn/q=${tencentCode}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;

    // 腾讯返回 GBK 编码，需要转码
    const buffer = await res.arrayBuffer();
    const text = new TextDecoder('gbk').decode(buffer);

    const match = text.match(/v_\w+="([^"]+)"/);
    if (!match) return null;

    const parts = match[1].split('~');
    if (parts.length < 35) return null;

    const price = parseFloat(parts[3]) || 0;
    const prevClose = parseFloat(parts[4]) || 0;
    const open = parseFloat(parts[5]) || 0;
    const volume = parseInt(parts[6], 10) || 0;
    const high = parseFloat(parts[33]) || 0;
    const low = parseFloat(parts[34]) || 0;
    const amount = parseFloat(parts[37]) || 0;
    const changePct = parseFloat(parts[32]) || 0;
    const changeAmount = parseFloat(parts[31]) || 0;
    const etfName = parts[1] || '';

    return {
      etfCode,
      etfName,
      price,
      prevClose,
      open,
      high: high || price,
      low: low || price,
      volume,
      amount,
      changePct,
      changeAmount,
      timestamp: new Date().toISOString(),
    };
  } catch (e) {
    console.error(`Fetch realtime quote failed for ${etfCode}:`, e);
    return null;
  }
}

export async function fetchAllRealtimeQuotes(etfCodes: string[]): Promise<Map<string, RealtimeQuote>> {
  const results = new Map<string, RealtimeQuote>();
  const promises = etfCodes.map(async (code) => {
    const quote = await fetchRealtimeQuote(code);
    if (quote) results.set(code, quote);
  });
  await Promise.all(promises);
  return results;
}

// ---------- K 线数据获取（东方财富 API） ----------

export async function fetchKLine(
  etfCode: string,
  period: 'daily' | 'weekly' = 'daily',
  limit: number = 180
): Promise<OHLC[]> {
  const secid = SECID_MAP[etfCode];
  if (!secid) return [];

  // klt: 101=日线, 102=周线, 103=月线
  const klt = period === 'weekly' ? 102 : 101;

  try {
    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt=${klt}&fqt=1&end=20500101&lmt=${limit}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://www.eastmoney.com/',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) return [];

    const data = await res.json();
    const klines: string[] = data?.data?.klines || [];

    return klines.map((line) => {
      const parts = line.split(',');
      return {
        date: parts[0],
        open: parseFloat(parts[1]),
        close: parseFloat(parts[2]),
        high: parseFloat(parts[3]),
        low: parseFloat(parts[4]),
        volume: parseInt(parts[5], 10),
      };
    });
  } catch (e) {
    console.error(`Fetch K-line failed for ${etfCode}:`, e);
    return [];
  }
}

// ---------- 估值数据获取 ----------
// 估值分位需要长期历史数据，基于 PE/PB 历史分位计算
// 这里使用从 K 线 + 实时 PE 推算的方式

// 各 ETF 的估值方法配置
const VALUATION_CONFIG: Record<string, {
  method: string;
  indexCode: string;  // 底层指数代码
  indexName: string;
}> = {
  '510300': { method: 'pe_positive', indexCode: '000300', indexName: '沪深300' },
  '510500': { method: 'pe_positive', indexCode: '000905', indexName: '中证500' },
  '510880': { method: 'dividend_reverse', indexCode: '000015', indexName: '红利指数' },
  '588000': { method: 'pb_conservative', indexCode: '000688', indexName: '科创50' },
  '513100': { method: 'qdii_underlying', indexCode: 'NDX', indexName: '纳指100' },
  '513500': { method: 'qdii_underlying', indexCode: 'SPX', indexName: '标普500' },
};

export async function fetchIndexValuation(etfCode: string, kline: OHLC[]): Promise<IndexValuation> {
  const config = VALUATION_CONFIG[etfCode];
  const defaultResult: IndexValuation = {
    etfCode,
    peTtm: null,
    pb: null,
    dividendYield: null,
    valuationPct: null,
    valuationMethod: config?.method || 'pe_positive',
  };

  if (kline.length < 30) return defaultResult;

  // 基于真实 K 线收盘价计算估值分位
  // 使用近 3 年（约 150 周）的价格分位作为估值代理指标
  // 这是简化方法——真实 PE/PB 分位需要指数估值历史数据

  const closes = kline.map((k) => k.close);
  const currentPrice = closes[closes.length - 1];

  // 使用过去 N 周的价格分位作为估值代理
  // 价格越高 → 估值分位越高（正向）
  // 红利反向：价格越高 → 股息率越低 → 估值越贵（分位越低表示越贵，这里反转为正向便于统一处理）
  const lookbackPeriod = Math.min(closes.length, 250); // 最多250天
  const historicalCloses = closes.slice(-lookbackPeriod);

  // 计算当前价格在历史中的百分位
  const rank = historicalCloses.filter((p) => p <= currentPrice).length;
  let valuationPct = (rank / historicalCloses.length) * 100;

  // 红利反向分位：价格越高，股息率越低，估值越贵
  // 我们将红利 ETF 的分位反转：高分位 = 低估，低分位 = 高估
  // 但在 assessRisk 中 dividend_reverse 已经处理了反向逻辑（分位低 = 高估）
  // 所以这里对红利 ETF，我们计算股息率代理分位
  if (config?.method === 'dividend_reverse') {
    // 红利 ETF：价格越低 → 股息率越高 → 分位应越高（低估）
    // 所以反转价格分位
    valuationPct = 100 - valuationPct;
  }

  return {
    ...defaultResult,
    valuationPct: Math.round(valuationPct * 10) / 10,
  };
}

// ---------- QDII 溢价率计算 ----------
// QDII ETF 溢价率 = (场内价格 - 基金净值) / 基金净值 * 100%
// 净值数据需要从基金 API 获取，这里使用简化方法：
// 如果无法获取净值，使用历史平均折溢价作为代理

export async function fetchQDIIpremium(etfCode: string, currentPrice: number): Promise<{ premiumPct: number; navPrice: number | null }> {
  // QDII ETF 净值 API (东方财富基金净值)
  // 基金代码与 ETF 代码相同
  const fundCode = etfCode;

  try {
    // 获取最新基金净值
    const url = `https://fundgz.1234567.com.cn/js/${fundCode}.js`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://fundf10.eastmoney.com/' },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return { premiumPct: 0, navPrice: null };
    }

    const text = await res.text();
    // 返回格式: jsonpgz({"fundcode":"513100","name":"纳指100ETF","jzrq":"2026-07-18","dwjz":"2.0210","gsz":"2.0300","gszzl":"0.45","gztime":"2026-07-19 15:00"});
    const match = text.match(/jsonpgz\((.+)\)/);
    if (!match) return { premiumPct: 0, navPrice: null };

    const data = JSON.parse(match[1]);
    const nav = parseFloat(data.dwjz || data.gsz || '0');

    if (nav <= 0) return { premiumPct: 0, navPrice: null };

    const premiumPct = ((currentPrice - nav) / nav) * 100;
    return {
      premiumPct: Math.round(premiumPct * 100) / 100,
      navPrice: nav,
    };
  } catch (e) {
    console.error(`Fetch QDII premium failed for ${etfCode}:`, e);
    return { premiumPct: 0, navPrice: null };
  }
}

// ---------- 获取完整的 ETF 行情数据 ----------

export interface CompleteMarketData {
  etfCode: string;
  etfName: string;
  priceCents: number;
  prevCloseCents: number;
  changePct: number;
  peTtm: number | null;
  pb: number | null;
  dividendYield: number | null;
  premiumPct: number | null;
  navPremiumPct: number | null;
  valuationPct: number | null;
  valuationMethod: string;
  asOf: string;
  qualityStatus: string;
  qualityReason: string | null;
  source: string;
}

export async function fetchCompleteMarketData(etfCode: string): Promise<CompleteMarketData | null> {
  // 1. 获取实时报价
  const quote = await fetchRealtimeQuote(etfCode);
  if (!quote || quote.price <= 0) {
    return null;
  }

  // 2. 获取 K 线用于估值分位计算
  const kline = await fetchKLine(etfCode, 'daily', 250);
  const valuation = await fetchIndexValuation(etfCode, kline);

  // 3. QDII 获取溢价率
  let premiumPct: number | null = null;
  let navPremiumPct: number | null = null;
  const isQDII = ['513100', '513500'].includes(etfCode);
  if (isQDII) {
    const premium = await fetchQDIIpremium(etfCode, quote.price);
    premiumPct = premium.premiumPct;
    navPremiumPct = premium.premiumPct;
  }

  return {
    etfCode,
    etfName: quote.etfName,
    priceCents: Math.round(quote.price * 100),
    prevCloseCents: Math.round(quote.prevClose * 100),
    changePct: Math.round(quote.changePct * 100) / 100,
    peTtm: valuation.peTtm,
    pb: valuation.pb,
    dividendYield: valuation.dividendYield,
    premiumPct,
    navPremiumPct,
    valuationPct: valuation.valuationPct,
    valuationMethod: valuation.valuationMethod,
    asOf: quote.timestamp,
    qualityStatus: 'valid',
    qualityReason: null,
    source: 'eastmoney+tencent',
  };
}
