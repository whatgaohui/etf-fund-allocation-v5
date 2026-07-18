import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET: 获取所有持仓
export async function GET() {
  const holdings = await db.holding.findMany({
    orderBy: { etfCode: 'asc' },
  });
  return NextResponse.json({
    holdings: holdings.map((h) => ({
      id: h.id,
      etfCode: h.etfCode,
      shares: h.shares,
      costPriceCents: h.costPriceCents,
      marketValueCents: h.marketValueCents,
      source: h.source,
      confirmedAt: h.confirmedAt,
      snapshotWeek: h.snapshotWeek,
    })),
  });
}

// PUT: 更新或创建持仓（手工录入）
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { etfCode, shares, costPriceCents, marketValueCents, source = 'manual' } = body as {
      etfCode: string;
      shares: number;
      costPriceCents: number;
      marketValueCents?: number;
      source?: string;
    };

    if (!etfCode || shares == null || costPriceCents == null) {
      return NextResponse.json({ ok: false, error: '缺少必要参数: etfCode, shares, costPriceCents' }, { status: 400 });
    }

    // 验证 ETF 存在
    const etf = await db.etf.findUnique({ where: { code: etfCode } });
    if (!etf) {
      return NextResponse.json({ ok: false, error: `ETF ${etfCode} 不存在` }, { status: 404 });
    }

    const mvc = marketValueCents ?? shares * costPriceCents;

    const existing = await db.holding.findFirst({ where: { etfCode } });
    let holding;
    if (existing) {
      holding = await db.holding.update({
        where: { id: existing.id },
        data: {
          shares,
          costPriceCents,
          marketValueCents: mvc,
          source,
          confirmedAt: new Date(),
        },
      });
    } else {
      holding = await db.holding.create({
        data: {
          etfCode,
          shares,
          costPriceCents,
          marketValueCents: mvc,
          source,
          confirmedAt: new Date(),
        },
      });
    }

    await db.auditLog.create({
      data: {
        action: 'holding_update',
        entityType: 'holding',
        entityId: holding.id,
        payloadJson: JSON.stringify({ etfCode, shares, costPriceCents, marketValueCents: mvc, source }),
      },
    });

    return NextResponse.json({ ok: true, holdingId: holding.id });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// DELETE: 删除持仓
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ ok: false, error: '缺少 id 参数' }, { status: 400 });
    }
    await db.holding.delete({ where: { id } });
    await db.auditLog.create({
      data: {
        action: 'holding_delete',
        entityType: 'holding',
        entityId: id,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
