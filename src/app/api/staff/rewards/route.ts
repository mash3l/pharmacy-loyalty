import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';

const KINDS = new Set(['delivery', 'percent', 'fixed']);

export async function GET() {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const { data, error } = await db()
    .from('rewards')
    .select('id, name_ar, points_cost, kind, value, active')
    .order('points_cost', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const name_ar = typeof body.name_ar === 'string' ? body.name_ar.trim() : '';
  const points_cost = Number(body.points_cost);
  const kind = String(body.kind || '');
  const value = Number(body.value ?? 0);

  if (!name_ar) return NextResponse.json({ error: 'اسم المكافأة مطلوب' }, { status: 400 });
  if (!KINDS.has(kind)) return NextResponse.json({ error: 'نوع المكافأة غير معروف' }, { status: 400 });
  if (!Number.isFinite(points_cost) || points_cost < 1) {
    return NextResponse.json({ error: 'النقاط المطلوبة غير صحيحة' }, { status: 400 });
  }
  if (kind !== 'delivery' && (!Number.isFinite(value) || value < 0)) {
    return NextResponse.json({ error: 'قيمة المكافأة غير صحيحة' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('rewards')
    .insert({
      name_ar,
      points_cost,
      kind,
      value: kind === 'delivery' ? 0 : value,
      active: body.active !== false,
    })
    .select('id, name_ar, points_cost, kind, value, active')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data, { status: 201 });
}
