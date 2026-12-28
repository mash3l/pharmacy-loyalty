import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth';
import { buildCustomerSearchFilters } from '@/lib/customerSearch';
import { db } from '@/lib/supabase';
import { newCardToken } from '@/lib/api';
import { isValidCustomerName, normalizeCustomerName } from '@/lib/customerValidation';
import { normalizeEgyptPhone } from '@/lib/phone';

const RECENT_DEFAULT = 5;
const RECENT_MAX = 20;
const CUSTOMER_SEARCH_LIMIT = 10;
const CUSTOMER_SEARCH_TIMEOUT_MS = 8_000;

type CreateBody = {
  name?: unknown;
  phone?: unknown;
  pos_code?: unknown;
};

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const url = new URL(req.url);
  const query = url.searchParams.get('q')?.trim();
  if (query) {
    const filters = buildCustomerSearchFilters(query);
    if (filters.length === 0) return NextResponse.json([]);

    const { data, error } = await db()
      .from('customers')
      .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at')
      .or(filters.join(','))
      .order('created_at', { ascending: false })
      .limit(CUSTOMER_SEARCH_LIMIT)
      .abortSignal(AbortSignal.timeout(CUSTOMER_SEARCH_TIMEOUT_MS));

    if (error) {
      const timedOut = error.name === 'AbortError';
      return NextResponse.json(
        { error: timedOut ? 'انتهت مهلة البحث عن العميل' : 'تعذر البحث عن العملاء' },
        { status: timedOut ? 504 : 500 },
      );
    }
    return NextResponse.json(data ?? []);
  }

  const recentRaw = Number(url.searchParams.get('recent') || RECENT_DEFAULT);
  const recent = Math.min(RECENT_MAX, Math.max(1, Number.isFinite(recentRaw) ? recentRaw : RECENT_DEFAULT));

  const { data, error } = await db()
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at, last_earn_at')
    .order('created_at', { ascending: false })
    .limit(recent);

  if (error) return NextResponse.json({ error: 'تعذر تحميل العملاء' }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as CreateBody;
  const name =
    typeof body.name === 'string' ? normalizeCustomerName(body.name) : '';
  const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');
  const posCode =
    typeof body.pos_code === 'string' ? body.pos_code.trim().slice(0, 80) || null : null;
  if (!isValidCustomerName(name)) {
    return NextResponse.json(
      { error: 'اكتب الاسم الأول واسم العائلة على الأقل.' },
      { status: 400 },
    );
  }
  if (!phone) return NextResponse.json({ error: 'رقم الموبايل غير صحيح' }, { status: 400 });

  const { data, error } = await db()
    .from('customers')
    .insert({
      name,
      phone,
      card_token: newCardToken(),
      points: 0,
      lifetime_egp: 0,
      pos_code: posCode,
    })
    .select(
      'phone, name, card_token, points, lifetime_egp, pos_code, last_earn_at, created_at, whatsapp_opt_out',
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'الرقم مسجل بالفعل' }, { status: 409 });
    }
    return NextResponse.json({ error: 'تعذر إنشاء الكارت' }, { status: 500 });
  }
  return NextResponse.json(data);
}
