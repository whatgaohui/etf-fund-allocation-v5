import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const versions = await db.strategyVersion.findMany({ orderBy: { createdAt: 'desc' } });
  return NextResponse.json({
    versions: versions.map((v) => ({
      id: v.id,
      version: v.version,
      status: v.status,
      parameters: JSON.parse(v.parameters),
      docRef: v.docRef,
      effectiveAt: v.effectiveAt,
      confirmedBy: v.confirmedBy,
      createReason: v.createReason,
      createdAt: v.createdAt,
    })),
  });
}
