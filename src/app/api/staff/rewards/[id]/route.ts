import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';

type Ctx = { params: Promise<{ id: string }> };

const KINDS = new Set(['delivery', 'percent', 'fixed']);

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const { id } = await params;
  const rewardId = Number(id);
  if (!Number.isFinite(rewardId)) {
    return NextResponse.json({ error: 'معرّف غير صحيح' }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};

  if ('active' in body) patch.active = Boolean(body.active);
  if (typeof body.name_ar === 'string' && body.name_ar.trim()) patch.name_ar = body.name_ar.trim();
  if ('points_cost' in body) {
    const n = Number(body.points_cost);
    if (!Number.isFinite(n) || n < 1) {
      return NextResponse.json({ error: 'النقاط المطلوبة غير صحيحة' }, { status: 400 });
    }
    patch.points_cost = n;
  }
  if ('kind' in body) {
    const kind = String(body.kind);
    if (!KINDS.has(kind)) return NextResponse.json({ error: 'نوع المكافأة غير معروف' }, { status: 400 });
    patch.kind = kind;
  }
  if ('value' in body) {
    const v = Number(body.value);
    if (!Number.isFinite(v) || v < 0) {
      return NextResponse.json({ error: 'قيمة المكافأة غير صحيحة' }, { status: 400 });
    }
    patch.value = v;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'لا توجد تعديلات' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('rewards')
    .update(patch)
    .eq('id', rewardId)
    .select('id, name_ar, points_cost, kind, value, active')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const { id } = await params;
  const rewardId = Number(id);
  if (!Number.isFinite(rewardId)) {
    return NextResponse.json({ error: 'معرّف غير صحيح' }, { status: 400 });
  }

  const { error } = await db().from('rewards').delete().eq('id', rewardId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
