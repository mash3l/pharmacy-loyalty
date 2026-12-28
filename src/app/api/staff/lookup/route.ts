import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth';
import { buildCustomerSearchFilters } from '@/lib/customerSearch';
import { db } from '@/lib/supabase';

const LOOKUP_TIMEOUT_MS = 8_000;

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const q = (new URL(req.url).searchParams.get('q') || '').trim();
  if (!q) return NextResponse.json([]);

  const filters = buildCustomerSearchFilters(q);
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
