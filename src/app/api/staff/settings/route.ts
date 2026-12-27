import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { DEFAULT_SETTINGS } from '@/lib/loyalty';

export async function GET() {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const { data, error } = await db()
    .from('loyalty_settings')
    .select('id, egp_per_point, exclude_medicine, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(
    data ?? {
      id: 1,
      egp_per_point: DEFAULT_SETTINGS.egp_per_point,
      exclude_medicine: DEFAULT_SETTINGS.exclude_medicine,
      updated_at: null,
    },
  );
}

export async function PUT(req: Request) {
  if (!(await isStaff())) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const egp = Number(body.egp_per_point);
  if (!Number.isFinite(egp) || egp < 1) {
    return NextResponse.json({ error: 'قيمة الجنيه لكل نقطة غير صحيحة' }, { status: 400 });
  }

  const row = {
    id: 1,
    egp_per_point: egp,
    exclude_medicine: Boolean(body.exclude_medicine),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db()
    .from('loyalty_settings')
    .upsert(row, { onConflict: 'id' })
    .select('id, egp_per_point, exclude_medicine, updated_at')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
