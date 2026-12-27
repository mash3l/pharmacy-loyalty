import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';

const TITLE_MAX = 120;
const BODY_MAX = 2000;
const SEGMENT_MAX = 40;

type TemplateBody = {
  title?: unknown;
  segment?: unknown;
  body?: unknown;
};

function readTemplateFields(input: TemplateBody) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const segment = typeof input.segment === 'string' ? input.segment.trim() : 'all';
  const body = typeof input.body === 'string' ? input.body.trim() : '';

  if (!title || title.length > TITLE_MAX) {
    return { error: 'عنوان القالب مطلوب وبحد أقصى 120 حرفاً' } as const;
  }
  if (!body || body.length > BODY_MAX) {
    return { error: 'نص الرسالة مطلوب وبحد أقصى 2000 حرف' } as const;
  }
  if (!segment || segment.length > SEGMENT_MAX) {
    return { error: 'الشريحة غير صحيحة' } as const;
  }
  return { title, segment, body } as const;
}

export async function GET() {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const { data, error } = await db()
    .from('message_templates')
    .select('id, title, segment, body, created_at')
    .order('id', { ascending: true });

  if (error) {
    return NextResponse.json({ error: 'تعذر تحميل القوالب' }, { status: 500 });
  }
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const raw = (await req.json().catch(() => ({}))) as TemplateBody;
  const parsed = readTemplateFields(raw);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { data, error } = await db()
    .from('message_templates')
    .insert({
      title: parsed.title,
      segment: parsed.segment,
      body: parsed.body,
    })
    .select('id, title, segment, body, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: 'تعذر حفظ القالب' }, { status: 500 });
  }
  return NextResponse.json(data, { status: 201 });
}
