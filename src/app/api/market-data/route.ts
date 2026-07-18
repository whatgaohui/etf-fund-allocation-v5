import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET: 获取最新行情
export async function GET(req: NextRequest) {
  const etfCode = req.nextUrl.searchParams.get('etfCode');
  const all = await db.marketData.findMany({
    where: etfCode ? { etfCode } : undefined,
    orderBy: { asOf: 'desc' },
    take: etfCode ? 1 : 100,
  });

  // 去重取最新
  const latest = new Map<string, typeof all[number]>();
  for (const md of all) {
    if (!latest.has(md.etfCode)) latest.set(md.etfCode, md);
  }

  return NextResponse.json({
    marketData: Array.from(latest.values()).map((md) => ({
      id: md.id,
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
      asOf: md.asOf,
      qualityStatus: md.qualityStatus,
      qualityReason: md.qualityReason,
      source: md.source,
    })),
  });
}

// PUT: 更新行情数据（手工录入或刷新）
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      etfCode,
      priceCents,
      prevCloseCents,
      changePct,
      peTtm,
      pb,
      dividendYield,
      premiumPct,
      navPremiumPct,
      valuationPct,
      valuationMethod,
      qualityStatus = 'valid',
      qualityReason,
      source = 'manual',
    } = body;

    if (!etfCode || priceCents == null) {
      return NextResponse.json({ ok: false, error: '缺少必要参数' }, { status: 400 });
    }

    const md = await db.marketData.create({
      data: {
        etfCode,
        priceCents,
        prevCloseCents: prevCloseCents ?? priceCents,
        changePct: changePct ?? 0,
        peTtm,
        pb,
        dividendYield,
        premiumPct,
        navPremiumPct,
        valuationPct,
        valuationMethod,
        qualityStatus,
        qualityReason,
        source,
        asOf: new Date(),
      },
    });

    await db.auditLog.create({
      data: {
        action: 'market_data_update',
        entityType: 'market_data',
        entityId: md.id,
        payloadJson: JSON.stringify({ etfCode, priceCents, source }),
      },
    });

    return NextResponse.json({ ok: true, marketDataId: md.id });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
