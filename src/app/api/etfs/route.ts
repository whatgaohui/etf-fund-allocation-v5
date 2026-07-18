import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const etfs = await db.etf.findMany({ orderBy: { code: 'asc' } });
  return NextResponse.json({
    etfs: etfs.map((e) => ({
      code: e.code,
      name: e.name,
      category: e.category,
      market: e.market,
      isQdii: e.isQdii,
      underlyingIndex: e.underlyingIndex,
      lotSize: e.lotSize,
    })),
  });
}
