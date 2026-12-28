import { NextResponse } from 'next/server';
import { findCustomer } from '@/lib/api';
import { guard } from '@/lib/auth';
import { normalizeEgyptPhone } from '@/lib/phone';
import { db } from '@/lib/supabase';

type AdjustBody = {
  phone?: unknown;
  customer_id?: unknown;
  delta?: unknown;
  reason?: unknown;
  expected_points?: unknown;
};

function phoneIdentifier(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return normalizeEgyptPhone(String(value));
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as AdjustBody;
  const phone = phoneIdentifier(body.phone ?? body.customer_id);
  const delta = Number(body.delta);
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

  if (!phone) return NextResponse.json({ error: 'رقم العميل غير صحيح' }, { status: 400 });
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 1_000_000) {
    return NextResponse.json({ error: 'عدد النقاط غير صحيح' }, { status: 400 });
  }
  if (reason.length < 2) {
    return NextResponse.json({ error: 'اكتب سبب التصحيح' }, { status: 400 });
  }
  if (
    body.expected_points !== undefined &&
    (!Number.isSafeInteger(Number(body.expected_points)) || Number(body.expected_points) < 0)
  ) {
    return NextResponse.json({ error: 'رصيد التراجع غير صحيح' }, { status: 400 });
  }

  const customer = await findCustomer(phone);
  if (!customer) return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 });

  const currentPoints = Number(customer.points ?? 0);
  if (
    body.expected_points !== undefined &&
    Number(body.expected_points) !== currentPoints
  ) {
    return NextResponse.json(
      { error: 'تغير رصيد العميل منذ آخر عملية، تعذر التراجع عنها.' },
      { status: 409 },
    );
  }

  const nextPoints = Math.max(0, currentPoints + delta);
  const actualDelta = nextPoints - currentPoints;
  const { data, error } = await db()
    .from('customers')
    .update({ points: nextPoints })
    .eq('phone', customer.phone)
    .eq('points', currentPoints)
    .select('phone, name, points')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'تعذر تحديث رصيد العميل' }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json(
      { error: 'تغير رصيد العميل أثناء الحفظ. أعد المحاولة.' },
      { status: 409 },
    );
  }

  return NextResponse.json({
    customer: data,
    previous_points: currentPoints,
    points: nextPoints,
    actual_delta: actualDelta,
    reason,
  });
}
