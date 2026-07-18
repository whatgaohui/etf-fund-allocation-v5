import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const accounts = await db.cashAccount.findMany({ orderBy: { accountType: 'asc' } });
  const ledgerEntries = await db.cashLedgerEntry.findMany({
    orderBy: { occurredAt: 'desc' },
    take: 50,
  });

  return NextResponse.json({
    accounts: accounts.map((a) => ({
      id: a.id,
      accountType: a.accountType,
      accountName: a.accountName,
      assignedAsset: a.assignedAsset,
      openingBalance: a.openingBalance,
      currentBalance: a.currentBalance,
      status: a.status,
      description: a.description,
    })),
    ledgerEntries: ledgerEntries.map((e) => ({
      id: e.id,
      debitAccountType: e.debitAccountType,
      creditAccountType: e.creditAccountType,
      amount: e.amount,
      sourceEvent: e.sourceEvent,
      referenceId: e.referenceId,
      memo: e.memo,
      occurredAt: e.occurredAt,
    })),
  });
}
