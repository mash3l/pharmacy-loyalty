import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { isValidCustomerName, normalizeCustomerName } from '@/lib/customerValidation';
import { normalizeEgyptPhone } from '@/lib/phone';
import { db } from '@/lib/supabase';

type Ctx = { params: Promise<{ phone: string }> };
type UpdateBody = {
  name?: unknown;
  pos_code?: unknown;
};

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const phone = normalizeEgyptPhone(decodeURIComponent((await params).phone));
  if (!phone) {
    return NextResponse.json({ error: 'رقم الموبايل غير صحيح' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as UpdateBody;
  const patch: { name?: string; pos_code?: string | null } = {};
  if (typeof body.name === 'string') {
    const name = normalizeCustomerName(body.name);
    if (!isValidCustomerName(name)) {
      return NextResponse.json(
        { error: 'اكتب الاسم الأول واسم العائلة على الأقل.' },
        { status: 400 },
      );
    }
    patch.name = name;
  }
  if (typeof body.pos_code === 'string') {
    patch.pos_code = body.pos_code.trim().slice(0, 80) || null;
  } else if (body.pos_code === null) {
    patch.pos_code = null;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'لا توجد بيانات لتعديلها' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('customers')
    .update(patch)
    .eq('phone', phone)
    .select(
      'phone, name, card_token, points, lifetime_egp, pos_code, last_earn_at, created_at, whatsapp_opt_out',
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'تعذر تحديث بيانات العميل' }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 });
  }
  return NextResponse.json(data);
}
