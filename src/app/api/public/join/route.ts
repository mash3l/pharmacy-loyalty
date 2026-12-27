import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { findCustomer, newCardToken } from '@/lib/api';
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

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as JoinBody;
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');

  if (name.length < 2) {
    return NextResponse.json({ error: 'اكتبي اسمك بالكامل' }, { status: 400 });
  }
  if (!phone) {
    return NextResponse.json({ error: 'رقم الموبايل غير صحيح' }, { status: 400 });
  }

  const sb = db();
  let customer = await findCustomer(phone);
  let created = false;

  if (customer?.card_token) {
    if (!customer.name && name) {
      const { data } = await sb
        .from('customers')
        .update({ name })
        .eq('phone', customer.phone)
        .select('phone, name, card_token, points, lifetime_egp')
        .single();
      if (data) customer = data;
    }
  } else if (customer) {
    const token = newCardToken();
    const { data, error } = await sb
      .from('customers')
      .update({ card_token: token, name: customer.name || name })
      .eq('phone', customer.phone)
      .select('phone, name, card_token, points, lifetime_egp')
      .single();
    if (error || !data) {
      return NextResponse.json({ error: 'تعذر تفعيل الكارت' }, { status: 500 });
    }
    customer = data;
    created = true;
  } else {
    const token = newCardToken();
    const { data, error } = await sb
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
    if (error || !data) {
      return NextResponse.json({ error: 'تعذر إنشاء الكارت' }, { status: 500 });
    }
    customer = data;
    created = true;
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
    { customer, created, whatsapp_url: url },
    { status: created ? 201 : 200 },
  );
}
