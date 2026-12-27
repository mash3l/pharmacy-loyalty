import { NextResponse } from 'next/server';
import { isStaff } from '@/lib/auth';
import { normalizeEgyptPhone } from '@/lib/phone';

const WEBHOOK_MISSING_AR =
  'لتفعيل الإرسال الجماعي التلقائي، أضف رابط بوت الواتساب في WHATSAPP_WEBHOOK_URL داخل .env.local (أو استخدم زر تصدير الإكسيل).';

/** Client queues one recipient at a time; reject bulk bursts that skip the safe delay. */
const MAX_RECIPIENTS_PER_REQUEST = 1;

type CampaignRecipient = {
  phone: string;
  message: string;
};

type SendBody = {
  recipients?: unknown;
  phone?: unknown;
  message?: unknown;
};

function readRecipients(body: SendBody): CampaignRecipient[] | null {
  if (Array.isArray(body.recipients)) {
    const list: CampaignRecipient[] = [];
    for (const item of body.recipients) {
      if (!item || typeof item !== 'object') continue;
      const row = item as { phone?: unknown; message?: unknown };
      const phone = normalizeEgyptPhone(typeof row.phone === 'string' ? row.phone : '');
      const message = typeof row.message === 'string' ? row.message.trim() : '';
      if (!phone || !message) continue;
      list.push({ phone, message });
    }
    return list;
  }

  const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!phone || !message) return null;
  return [{ phone, message }];
}

async function postToWebhook(
  endpoint: string,
  recipient: CampaignRecipient,
): Promise<boolean> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'campaign',
        phone: recipient.phone,
        text: recipient.message,
        url: `https://wa.me/${recipient.phone}?text=${encodeURIComponent(recipient.message)}`,
        at: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!(await isStaff())) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const webhook = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  if (!webhook) {
    return NextResponse.json({ error: WEBHOOK_MISSING_AR }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as SendBody;
  if (Array.isArray(body.recipients) && body.recipients.length > MAX_RECIPIENTS_PER_REQUEST) {
    return NextResponse.json(
      {
        error: `يُسمح بـ ${MAX_RECIPIENTS_PER_REQUEST} مستلم فقط لكل طلب. استخدمي الطابور الآمن من الواجهة.`,
      },
      { status: 400 },
    );
  }

  const recipients = readRecipients(body);
  if (!recipients || recipients.length === 0) {
    return NextResponse.json({ error: 'لا توجد رسائل صالحة للإرسال' }, { status: 400 });
  }
  if (recipients.length > MAX_RECIPIENTS_PER_REQUEST) {
    return NextResponse.json(
      {
        error: `يُسمح بـ ${MAX_RECIPIENTS_PER_REQUEST} مستلم فقط لكل طلب. استخدمي الطابور الآمن من الواجهة.`,
      },
      { status: 400 },
    );
  }

  let sent = 0;
  for (const recipient of recipients) {
    const ok = await postToWebhook(webhook, recipient);
    if (!ok) {
      return NextResponse.json(
        {
          error: 'تعذر إرسال إحدى الرسائل عبر بوت الواتساب. تحققي من الرابط ثم أعيدي المحاولة.',
          sent,
        },
        { status: 502 },
      );
    }
    sent += 1;
  }

  return NextResponse.json({ sent, total: recipients.length });
}
