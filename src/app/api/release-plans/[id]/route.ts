import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// PATCH: 释放计划状态迁移 (pause / resume / reset)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { action, reason } = body as { action: 'pause' | 'resume' | 'reset'; reason?: string };

    const plan = await db.releasePlan.findUnique({
      where: { id },
      include: { account: true },
    });

    if (!plan) {
      return NextResponse.json({ ok: false, error: '释放计划不存在' }, { status: 404 });
    }

    // 状态机校验
    const validTransitions: Record<string, string[]> = {
      idle: ['releasing'],
      releasing: ['paused', 'completed'],
      paused: ['releasing', 'completed'],
      completed: ['idle'], // 重置
    };

    let newState = plan.state;
    let updates: any = {};

    if (action === 'pause') {
      if (plan.state !== 'releasing') {
        return NextResponse.json({ ok: false, error: `状态 ${plan.state} 不允许暂停` }, { status: 400 });
      }
      newState = 'paused';
      updates = { state: newState };
    } else if (action === 'resume') {
      if (plan.state !== 'paused') {
        return NextResponse.json({ ok: false, error: `状态 ${plan.state} 不允许恢复` }, { status: 400 });
      }
      newState = 'releasing';
      updates = { state: newState };
    } else if (action === 'reset') {
      if (plan.state !== 'completed') {
        return NextResponse.json({ ok: false, error: `状态 ${plan.state} 不允许重置` }, { status: 400 });
      }
      newState = 'idle';
      updates = {
        state: newState,
        weeksRemaining: plan.weeksTotal,
        consecutiveSuspendWeeks: 0,
      };
    } else {
      return NextResponse.json({ ok: false, error: `未知操作: ${action}` }, { status: 400 });
    }

    if (!validTransitions[plan.state]?.includes(newState)) {
      return NextResponse.json({
        ok: false,
        error: `非法状态迁移: ${plan.state} → ${newState}`,
      }, { status: 400 });
    }

    const updated = await db.releasePlan.update({
      where: { id },
      data: updates,
    });

    await db.auditLog.create({
      data: {
        action: `release_plan_${action}`,
        entityType: 'release_plan',
        entityId: id,
        payloadJson: JSON.stringify({
          from: plan.state,
          to: newState,
          reason,
          assignedAsset: plan.assignedAsset,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      planId: id,
      previousState: plan.state,
      newState,
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
