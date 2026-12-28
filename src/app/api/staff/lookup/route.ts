import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { egyptPhoneLocalForm, normalizeEgyptPhone } from '@/lib/phone';

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const q = (new URL(req.url).searchParams.get('q') || '').trim();
  if (!q) return NextResponse.json([]);

  const { data: codeMatches, error: codeError } = await db()
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at')
    .ilike('pos_code', q.replace(/[\\%_]/g, '\\$&'))
    .limit(10);

  if (codeError) return NextResponse.json({ error: 'تعذر البحث' }, { status: 500 });
  if (codeMatches?.length) return NextResponse.json(codeMatches);

  const normalized = normalizeEgyptPhone(q);
  const local = normalized ? egyptPhoneLocalForm(normalized) : '';
  const digits = q.replace(/\D/g, '');
  const code = q.toUpperCase().replace(/[^0-9A-F]/g, '');
  const filters: string[] = [];

  if (code.length >= 8) filters.push(`card_token.eq.${code}`);
  if (normalized) {
    filters.push(`phone.eq.${normalized}`);
    if (local) filters.push(`phone.eq.${local}`);
  } else if (/^\d+$/.test(q) && digits.length >= 4) {
    filters.push(`phone.ilike.%${digits}%`);
  }

  if (!filters.length) return NextResponse.json([]);

  const { data, error } = await db()
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at')
    .or(filters.join(','))
    .limit(10);

  if (error) return NextResponse.json({ error: 'تعذر البحث' }, { status: 500 });
  return NextResponse.json(data ?? []);
}
