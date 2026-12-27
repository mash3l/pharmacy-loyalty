import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { normalizeEgyptPhone } from '@/lib/phone';
import { db } from '@/lib/supabase';

type Ctx = { params: Promise<{ phone: string }> };

type OptOutBody = {
  whatsapp_opt_out?: unknown;
};

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const rawPhone = decodeURIComponent((await params).phone);
  const phone = normalizeEgyptPhone(rawPhone);
  if (!phone) {
    return NextResponse.json({ error: 'رقم الموبايل غير صحيح' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as OptOutBody;
  if (typeof body.whatsapp_opt_out !== 'boolean') {
    return NextResponse.json({ error: 'قيمة الاستثناء غير صحيحة' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('customers')
    .update({ whatsapp_opt_out: body.whatsapp_opt_out })
    .eq('phone', phone)
    .select('phone, name, card_token, points, lifetime_egp, last_earn_at, created_at, whatsapp_opt_out')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'تعذر تحديث حالة الاستثناء' }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 });
  }

  return NextResponse.json(data);
}
