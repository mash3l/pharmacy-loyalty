import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { normalizeEgyptPhoneSearch } from '@/lib/phone';

function escapeFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const q = (new URL(req.url).searchParams.get('q') || '').trim();
  if (!q) return NextResponse.json([]);

  const { variants } = normalizeEgyptPhoneSearch(q);
  const filters = [
    `name.ilike.${escapeFilterValue(`*${q}*`)}`,
    `pos_code.ilike.${escapeFilterValue(`*${q}*`)}`,
    ...variants.map((variant) => `phone.ilike.${escapeFilterValue(`*${variant}*`)}`),
  ];

  const { data, error } = await db()
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at')
    .or(filters.join(','))
    .limit(10);

  if (error) return NextResponse.json({ error: 'تعذر البحث' }, { status: 500 });
  return NextResponse.json(data ?? []);
}
