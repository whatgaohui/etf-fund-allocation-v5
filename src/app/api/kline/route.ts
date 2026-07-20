import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { fetchKLine } from '@/lib/v5/market-data';
import { calculateMACD, calculateSMA, aggregateToWeekly } from '@/lib/v5/technical';

export const dynamic = 'force-dynamic';

// GET: 获取 K 线数据及技术指标（真实数据）
export async function GET(req: NextRequest) {
  const etfCode = req.nextUrl.searchParams.get('etfCode');
  const period = (req.nextUrl.searchParams.get('period') || 'daily') as 'daily' | 'weekly';

  if (!etfCode) {
    return NextResponse.json({ ok: false, error: '缺少 etfCode' }, { status: 400 });
  }

  const etf = await db.etf.findUnique({ where: { code: etfCode } });
  if (!etf) {
    return NextResponse.json({ ok: false, error: 'ETF 不存在' }, { status: 404 });
  }

  // 获取真实 K 线数据（日線 250 天，足够转换为周线和计算 MA40）
  let dailyKline = await fetchKLine(etfCode, 'daily', 250);

  // 如果获取失败，尝试从数据库读取最近的行情价作为单点回退
  if (dailyKline.length === 0) {
    const latestMd = await db.marketData.findFirst({
      where: { etfCode },
      orderBy: { asOf: 'desc' },
    });
    if (!latestMd) {
      return NextResponse.json({ ok: false, error: '无法获取 K 线数据且无历史行情' }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      etf: { code: etf.code, name: etf.name },
      period,
      kline: [],
      latest: {
        price: latestMd.priceCents / 100,
        macd: 0,
        signal: 0,
        histogram: 0,
        ma20: null,
        ma40: null,
      },
      warning: 'K线数据获取失败，仅返回最新行情价',
    });
  }

  // 根据周期返回
  const kline = period === 'weekly' ? aggregateToWeekly(dailyKline) : dailyKline;
  const closes = kline.map((k) => k.close);

  // 计算 MACD
  const macdArr = calculateMACD(closes, 12, 26, 9);

  // 计算 MA20, MA40
  const ma20 = calculateSMA(closes, Math.min(20, closes.length));
  const ma40 = calculateSMA(closes, Math.min(40, closes.length));

  return NextResponse.json({
    ok: true,
    etf: { code: etf.code, name: etf.name },
    period,
    kline: kline.map((k, i) => ({
      date: k.date,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
      volume: k.volume,
      macd: macdArr[i]?.macd ?? 0,
      macdSignal: macdArr[i]?.signal ?? 0,
      macdHist: macdArr[i]?.histogram ?? 0,
      ma20: isNaN(ma20[i]) ? null : ma20[i],
      ma40: isNaN(ma40[i]) ? null : ma40[i],
    })),
    latest: {
      price: closes[closes.length - 1],
      macd: macdArr[macdArr.length - 1]?.macd ?? 0,
      signal: macdArr[macdArr.length - 1]?.signal ?? 0,
      histogram: macdArr[macdArr.length - 1]?.histogram ?? 0,
      ma20: ma20[ma20.length - 1],
      ma40: ma40[ma40.length - 1],
    },
    source: 'eastmoney',
  });
}
