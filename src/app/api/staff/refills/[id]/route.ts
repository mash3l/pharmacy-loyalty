import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const id = parseId((await params).id);
  if (id === null) {
    return NextResponse.json({ error: 'معرّف غير صحيح' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as { reminded?: unknown };
  if (typeof body.reminded !== 'boolean') {
    return NextResponse.json({ error: 'قيمة التذكير غير صحيحة' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('chronic_refills')
    .update({ reminded: body.reminded })
    .eq('id', id)
    .select('id, customer_phone, medicine_name, duration_days, next_refill_date, reminded')
    .single();

  if (error) {
    return NextResponse.json({ error: 'تعذر تحديث سجل التجديد' }, { status: 500 });
  }
  return NextResponse.json(data);
}
