import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET: 获取人工覆盖列表
export async function GET() {
  const overrides = await db.manualOverride.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return NextResponse.json({
    overrides: overrides.map((o) => ({
      id: o.id,
      strategyVersionId: o.strategyVersionId,
      rule: o.rule,
      target: o.target,
      beforeValue: JSON.parse(o.beforeValue),
      afterValue: JSON.parse(o.afterValue),
      reason: o.reason,
      effectiveAt: o.effectiveAt,
      expiresAt: o.expiresAt,
      confirmedBy: o.confirmedBy,
      createdAt: o.createdAt,
    })),
  });
}

// POST: 创建人工覆盖
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { rule, target, beforeValue, afterValue, reason, expiresAt } = body as {
      rule: string;
      target?: string;
      beforeValue: any;
      afterValue: any;
      reason: string;
      expiresAt?: string;
    };

    if (!rule || !beforeValue || !afterValue || !reason) {
      return NextResponse.json({ ok: false, error: '缺少必要参数: rule, beforeValue, afterValue, reason' }, { status: 400 });
    }

    // 获取当前策略版本
    const strategyVersion = await db.strategyVersion.findFirst({ where: { status: 'active' } });

    // 检查规则是否可覆盖（黑名单、停牌、严重数据冲突不可覆盖）
    const nonOverridableRules = ['hard_veto', 'blacklist', 'suspended', 'data_conflict_critical'];
    if (nonOverridableRules.includes(rule)) {
      return NextResponse.json({
        ok: false,
        error: `规则 ${rule} 不可人工覆盖（黑名单/停牌/严重数据冲突默认不可覆盖）`,
      }, { status: 400 });
    }

    const override = await db.manualOverride.create({
      data: {
        strategyVersionId: strategyVersion?.id,
        rule,
        target,
        beforeValue: JSON.stringify(beforeValue),
        afterValue: JSON.stringify(afterValue),
        reason,
        effectiveAt: new Date(),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        confirmedBy: 'owner',
      },
    });

    await db.auditLog.create({
      data: {
        action: 'override_create',
        entityType: 'manual_override',
        entityId: override.id,
        payloadJson: JSON.stringify({ rule, target, reason }),
      },
    });

    return NextResponse.json({ ok: true, overrideId: override.id });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// DELETE: 撤销人工覆盖
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ ok: false, error: '缺少 id 参数' }, { status: 400 });
    }

    await db.manualOverride.delete({ where: { id } });

    await db.auditLog.create({
      data: {
        action: 'override_revoke',
        entityType: 'manual_override',
        entityId: id,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
