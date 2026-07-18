import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

// GET: 获取执行订单（支持按 calculationId 过滤）
export async function GET(req: NextRequest) {
  const calculationId = req.nextUrl.searchParams.get('calculationId');
  const orders = await db.executionOrder.findMany({
    where: calculationId ? { calculationId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { fills: true },
  });

  return NextResponse.json({
    orders: orders.map((o) => ({
      id: o.id,
      calculationId: o.calculationId,
      etfCode: o.etfCode,
      etfName: o.etfName,
      side: o.side,
      plannedAmount: o.plannedAmount,
      plannedShares: o.plannedShares,
      plannedPrice: o.plannedPrice,
      bucket: o.bucket,
      mode: o.mode,
      status: o.status,
      rejectReason: o.rejectReason,
      plannedDate: o.plannedDate,
      expiresAt: o.expiresAt,
      createdAt: o.createdAt,
      fills: o.fills.map((f) => ({
        id: f.id,
        price: f.price,
        shares: f.shares,
        amount: f.amount,
        fee: f.fee,
        status: f.status,
        executedAt: f.executedAt,
      })),
    })),
  });
}

// PATCH: 确认/拒绝订单
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { orderId, action, reason, calculationId } = body as {
      orderId?: string;
      action: 'confirm' | 'reject' | 'confirm_all' | 'cancel';
      reason?: string;
      calculationId?: string;
    };

    if (action === 'confirm_all' && calculationId) {
      // 确认整单：将同一计算的所有 pending 订单置为 confirmed
      await db.executionOrder.updateMany({
        where: { calculationId, status: 'pending' },
        data: { status: 'confirmed' },
      });
      // 更新计算状态
      await db.calculation.update({
        where: { id: calculationId },
        data: { status: 'confirmed' },
      });
      await db.auditLog.create({
        data: {
          action: 'order_confirm',
          entityType: 'calculation',
          entityId: calculationId,
          payloadJson: JSON.stringify({ action: 'confirm_all' }),
        },
      });
      return NextResponse.json({ ok: true, action: 'confirm_all', calculationId });
    }

    if (!orderId) {
      return NextResponse.json({ ok: false, error: '缺少 orderId' }, { status: 400 });
    }

    const order = await db.executionOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      return NextResponse.json({ ok: false, error: '订单不存在' }, { status: 404 });
    }

    // 状态机校验
    if (order.status !== 'pending' && order.status !== 'confirmed') {
      return NextResponse.json({ ok: false, error: `订单状态 ${order.status} 不允许此操作` }, { status: 400 });
    }

    if (action === 'confirm') {
      await db.executionOrder.update({ where: { id: orderId }, data: { status: 'confirmed' } });
    } else if (action === 'reject') {
      await db.executionOrder.update({ where: { id: orderId }, data: { status: 'rejected', rejectReason: reason } });
    } else if (action === 'cancel') {
      await db.executionOrder.update({ where: { id: orderId }, data: { status: 'cancelled' } });
    }

    await db.auditLog.create({
      data: {
        action: `order_${action}`,
        entityType: 'execution_order',
        entityId: orderId,
        payloadJson: JSON.stringify({ reason }),
      },
    });

    return NextResponse.json({ ok: true, orderId, action });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
