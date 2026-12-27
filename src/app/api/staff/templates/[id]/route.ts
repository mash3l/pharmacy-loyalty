import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';

type Ctx = { params: Promise<{ id: string }> };

const TITLE_MAX = 120;
const BODY_MAX = 2000;
const SEGMENT_MAX = 40;

type PatchBody = {
  title?: unknown;
  segment?: unknown;
  body?: unknown;
};

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PATCH(req: Request, { params }: Ctx) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const id = parseId((await params).id);
  if (id === null) {
    return NextResponse.json({ error: 'معرّف غير صحيح' }, { status: 400 });
  }

  const raw = (await req.json().catch(() => ({}))) as PatchBody;
  const patch: Record<string, string> = {};

  if ('title' in raw) {
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title || title.length > TITLE_MAX) {
      return NextResponse.json({ error: 'عنوان القالب غير صحيح' }, { status: 400 });
    }
    patch.title = title;
  }
  if ('segment' in raw) {
    const segment = typeof raw.segment === 'string' ? raw.segment.trim() : '';
    if (!segment || segment.length > SEGMENT_MAX) {
      return NextResponse.json({ error: 'الشريحة غير صحيحة' }, { status: 400 });
    }
    patch.segment = segment;
  }
  if ('body' in raw) {
    const body = typeof raw.body === 'string' ? raw.body.trim() : '';
    if (!body || body.length > BODY_MAX) {
      return NextResponse.json({ error: 'نص الرسالة غير صحيح' }, { status: 400 });
    }
    patch.body = body;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'لا توجد تعديلات' }, { status: 400 });
  }

  const { data, error } = await db()
    .from('message_templates')
    .update(patch)
    .eq('id', id)
    .select('id, title, segment, body, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: 'تعذر تعديل القالب' }, { status: 500 });
  }
  return NextResponse.json(data);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const id = parseId((await params).id);
  if (id === null) {
    return NextResponse.json({ error: 'معرّف غير صحيح' }, { status: 400 });
  }

  const { error } = await db().from('message_templates').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: 'تعذر حذف القالب' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
