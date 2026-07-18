import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateMockKLine, calculateTechnicalIndicators } from '@/lib/v5/technical';
import { getWeekKey } from '@/lib/v5/engine';

export const dynamic = 'force-dynamic';

// POST: 计算并保存技术指标
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { etfCode, useMockData = true } = body as { etfCode?: string; useMockData?: boolean };

    const etfs = etfCode
      ? [await db.etf.findUnique({ where: { code: etfCode } })].filter(Boolean)
      : await db.etf.findMany();

    const results: any[] = [];

    for (const etf of etfs) {
      if (!etf) continue;

      // 获取最新行情价格
      const latestMd = await db.marketData.findFirst({
        where: { etfCode: etf.code },
        orderBy: { asOf: 'desc' },
      });

      if (!latestMd) {
        results.push({ etfCode: etf.code, error: '无行情数据' });
        continue;
      }

      const currentPrice = latestMd.priceCents / 100;

      // 生成或获取 K 线数据
      const kline = generateMockKLine(etf.code, currentPrice, 120);
      const closes = kline.map((k) => k.close);
      const dates = kline.map((k) => k.date);

      // 计算技术指标
      const indicators = calculateTechnicalIndicators(closes, dates, currentPrice);

      if (!indicators) {
        results.push({ etfCode: etf.code, error: 'K线数据不足' });
        continue;
      }

      const weekKey = getWeekKey();

      // 保存或更新技术状态
      const existing = await db.technicalState.findFirst({
        where: { etfCode: etf.code, weekKey },
      });

      const data = {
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
        asOf: new Date(),
      };

      if (existing) {
        await db.technicalState.update({ where: { id: existing.id }, data });
      } else {
        await db.technicalState.create({ data });
      }

      results.push({
        etfCode: etf.code,
        etfName: etf.name,
        weekKey,
        finalClassification: indicators.finalClassification,
        coefficient: indicators.coefficient,
        executionMode: indicators.executionMode,
        weeklyAtomic: indicators.weeklyAtomic,
        dailyAtomic: indicators.dailyAtomic,
        macdDaily: indicators.macdDaily.macd,
        macdSignalDaily: indicators.macdDaily.signal,
        macdWeekly: indicators.macdWeekly.macd,
        ma20w: indicators.ma20w,
        ma40w: indicators.ma40w,
        klinePoints: kline.length,
      });
    }

    await db.auditLog.create({
      data: {
        action: 'technical_calc',
        entityType: 'technical_state',
        entityId: etfCode || 'all',
        payloadJson: JSON.stringify({ count: results.length, useMockData }),
      },
    });

    return NextResponse.json({ ok: true, results });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('Technical calc error:', error);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// GET: 获取技术指标
export async function GET(req: NextRequest) {
  const etfCode = req.nextUrl.searchParams.get('etfCode');
  const states = await db.technicalState.findMany({
    where: etfCode ? { etfCode } : undefined,
    orderBy: { createdAt: 'desc' },
  });

  // 去重取最新
  const latest = new Map<string, typeof states[number]>();
  for (const s of states) {
    if (!latest.has(s.etfCode)) latest.set(s.etfCode, s);
  }

  return NextResponse.json({
    technicalStates: Array.from(latest.values()).map((s) => ({
      id: s.id,
      etfCode: s.etfCode,
      weekKey: s.weekKey,
      macdDaily: s.macdDaily,
      macdSignalDaily: s.macdSignalDaily,
      macdHistDaily: s.macdHistDaily,
      macdWeekly: s.macdWeekly,
      macdSignalWeekly: s.macdSignalWeekly,
      ma20w: s.ma20w,
      ma40w: s.ma40w,
      weeklyAtomic: s.weeklyAtomic,
      dailyAtomic: s.dailyAtomic,
      finalClassification: s.finalClassification,
      coefficient: s.coefficient,
      executionMode: s.executionMode,
      asOf: s.asOf,
    })),
  });
}
