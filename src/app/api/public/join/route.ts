import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { findCustomer, newCardToken } from '@/lib/api';
import { isValidCustomerName, normalizeCustomerName } from '@/lib/customerValidation';
import { normalizeEgyptPhone } from '@/lib/phone';
import {
  notifyWhatsAppWebhook,
  waMeLink,
  welcomeMessage,
} from '@/lib/whatsapp';

type JoinBody = {
  name?: unknown;
  phone?: unknown;
};

const JOIN_RATE_LIMIT = 5;
const JOIN_RATE_WINDOW_MS = 60_000;
const MAX_TRACKED_IPS = 10_000;
const joinRequests = new Map<string, number[]>();
const EXISTING_CUSTOMER_MESSAGE =
  'رقمك مسجل لدينا بالفعل! اطلب رابط كارتك من الكاشير أو عبر واتساب الصيدلية.';

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (joinRequests.get(ip) ?? []).filter(
    (timestamp) => now - timestamp < JOIN_RATE_WINDOW_MS,
  );
  if (recent.length >= JOIN_RATE_LIMIT) {
    joinRequests.set(ip, recent);
    return true;
  }
  recent.push(now);
  if (!joinRequests.has(ip) && joinRequests.size >= MAX_TRACKED_IPS) {
    const oldestIp = joinRequests.keys().next().value;
    if (oldestIp) joinRequests.delete(oldestIp);
  }
  joinRequests.set(ip, recent);
  return false;
}

export async function POST(req: Request) {
  const forwardedFor = req.headers.get('x-forwarded-for');
  const ip =
    forwardedFor?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: 'محاولات كثيرة. حاول مرة أخرى بعد دقيقة.' }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as JoinBody;
  const name =
    typeof body.name === 'string' ? normalizeCustomerName(body.name) : '';
  const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');

  if (!phone) {
    return NextResponse.json({ error: 'رقم الموبايل غير صحيح' }, { status: 400 });
  }

  const sb = db();
  const existingCustomer = await findCustomer(phone);
  if (existingCustomer) {
    return NextResponse.json({ error: EXISTING_CUSTOMER_MESSAGE }, { status: 409 });
  }
  if (!isValidCustomerName(name)) {
    return NextResponse.json(
      { error: 'اكتبي الاسم الأول واسم العائلة على الأقل.' },
      { status: 400 },
    );
  }

  const token = newCardToken();
  const { data: customer, error } = await sb
    .from('customers')
    .insert({
      phone,
      name,
      card_token: token,
      points: 0,
      lifetime_egp: 0,
    })
    .select('phone, name, card_token, points, lifetime_egp')
    .single();
  if (error || !customer) {
    if (error?.code === '23505') {
      return NextResponse.json({ error: EXISTING_CUSTOMER_MESSAGE }, { status: 409 });
    }
    return NextResponse.json({ error: 'تعذر إنشاء الكارت' }, { status: 500 });
  }

  if (!customer.card_token) {
    return NextResponse.json({ error: 'تعذر فتح الكارت' }, { status: 500 });
  }

  const displayName = customer.name || name;
  const text = welcomeMessage(displayName, customer.card_token);
  const url = waMeLink(phone, text);
  await notifyWhatsAppWebhook({
    type: 'welcome',
    phone,
    name: displayName,
    card_token: customer.card_token,
    text,
    url,
  });

  return NextResponse.json(
    { customer, created: true, whatsapp_url: url },
    { status: 201 },
  );
}
