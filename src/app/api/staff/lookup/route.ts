import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { normalizeEgyptPhoneSearch } from '@/lib/phone';

const LOOKUP_TIMEOUT_MS = 8_000;

function escapeFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const q = (new URL(req.url).searchParams.get('q') || '').trim();
  if (!q) return NextResponse.json([]);

  const { variants } = normalizeEgyptPhoneSearch(q);
  const searchText = q.replace(/[,*()]/g, ' ').trim();
  const filters = [
    ...(searchText
      ? [
          `name.ilike.${escapeFilterValue(`*${searchText}*`)}`,
          `pos_code.ilike.${escapeFilterValue(`*${searchText}*`)}`,
        ]
      : []),
    ...variants.map((variant) => `phone.ilike.*${variant}*`),
  ];
  if (!filters.length) return NextResponse.json([]);

  const { data, error } = await db()
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp, pos_code, created_at')
    .or(filters.join(','))
    .limit(10)
    .abortSignal(AbortSignal.timeout(LOOKUP_TIMEOUT_MS));

  if (error) {
    const timedOut = error.name === 'AbortError';
    return NextResponse.json(
      { error: timedOut ? 'انتهت مهلة البحث عن العميل' : 'تعذر البحث عن العملاء' },
      { status: timedOut ? 504 : 500 },
    );
  }
  return NextResponse.json(data ?? []);
}
