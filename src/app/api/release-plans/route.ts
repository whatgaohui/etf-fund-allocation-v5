import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const plans = await db.releasePlan.findMany({
    include: { account: true },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({
    plans: plans.map((p) => ({
      id: p.id,
      planType: p.planType,
      accountType: p.account.accountType,
      accountName: p.account.accountName,
      assignedAsset: p.assignedAsset,
      state: p.state,
      weeksTotal: p.weeksTotal,
      weeksRemaining: p.weeksRemaining,
      balanceCents: p.balance,
      weeklyPlannedCents: p.weeklyPlanned,
      consecutiveSuspendWeeks: p.consecutiveSuspendWeeks,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  });
}
