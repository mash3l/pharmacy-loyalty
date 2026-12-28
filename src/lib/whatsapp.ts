import { normalizeEgyptPhone } from './phone';

export type RewardHint = { name_ar: string; points_cost: number };

function readConfiguredAppBaseUrl(): string | null {
  const configuredUrl = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configuredUrl) return null;

  const parsedUrl = new URL(configuredUrl);
  if (
    !['http:', 'https:'].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error('APP_URL or NEXT_PUBLIC_APP_URL must be a public HTTP(S) base URL');
  }
  const path = parsedUrl.pathname.replace(/\/+$/, '');
  return `${parsedUrl.origin}${path}`;
}

export function appBaseUrl(): string {
  const baseUrl = readConfiguredAppBaseUrl();
  if (!baseUrl) throw new Error('APP_URL or NEXT_PUBLIC_APP_URL must be configured');
  return baseUrl;
}

export function cardUrl(token: string) {
  return `${appBaseUrl()}/card/${encodeURIComponent(token)}`;
}

/** يبني رابط wa.me بالصيغة الموحدة 201XXXXXXXXX */
export function waMeLink(phone: string, text: string) {
  const intl = normalizeEgyptPhone(phone);
  if (!intl) return '';
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export function nextRewardGap(points: number, rewards: RewardHint[]) {
  const sorted = [...rewards].sort((a, b) => a.points_cost - b.points_cost);
  const next = sorted.find((r) => points < r.points_cost);
  if (!next) return null;
  return { name_ar: next.name_ar, remaining: next.points_cost - points };
}

export function welcomeMessage(name: string, token: string) {
  const link = cardUrl(token);
  return (
    `أهلاً ${name}\n` +
    `تم تفعيل كارت الولاء بنجاح.\n` +
    `تابعي رصيدك ومكافآتك من هنا:\n${link}`
  );
}

export function earnMessage(opts: {
  name: string;
  amount: number;
  pointsEarned: number;
  balance: number;
  next?: { name_ar: string; remaining: number } | null;
}) {
  const lines = [
    `مرحباً ${opts.name}`,
    `تمت إضافة نقاط على مشترياتك.`,
    `المبلغ: ${opts.amount.toFixed(2)} ج`,
    `النقاط المكتسبة: +${opts.pointsEarned}`,
    `رصيدك الحالي: ${opts.balance} نقطة`,
  ];
  if (opts.next) {
    lines.push(`باقي ${opts.next.remaining} نقطة على «${opts.next.name_ar}».`);
  } else {
    lines.push('مبروك! رصيدك يغطي أعلى المكافآت المتاحة.');
  }
  return lines.join('\n');
}

export function redeemMessage(opts: {
  name: string;
  rewardName: string;
  balance: number;
}) {
  return (
    `تم صرف المكافأة بنجاح.\n` +
    `المكافأة: ${opts.rewardName}\n` +
    `يا ${opts.name}، رصيدك المتبقي: ${opts.balance} نقطة.\n` +
    `شكراً لثقتك بنا.`
  );
}

export type WhatsAppEvent =
  | { type: 'welcome'; phone: string; name: string; card_token: string; text: string; url: string }
  | {
      type: 'earn';
      phone: string;
      name: string;
      amount: number;
      points_earned: number;
      balance: number;
      text: string;
      url: string;
    }
  | {
      type: 'redeem';
      phone: string;
      name: string;
      reward: string;
      balance: number;
      text: string;
      url: string;
    };

function webhookLogTarget(endpoint: string | undefined): string | null {
  if (!endpoint) return null;
  try {
    return new URL(endpoint).origin;
  } catch {
    return 'invalid-url';
  }
}

export async function postWhatsAppWebhook(
  eventType: string,
  payload: Record<string, unknown>,
  baseUrl: string | null,
): Promise<boolean> {
  const endpoint = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const target = webhookLogTarget(endpoint);
  console.info('[whatsapp] webhook delivery', { eventType, baseUrl, target });
  if (!endpoint) {
    console.warn('[whatsapp] WHATSAPP_WEBHOOK_URL is not configured', { eventType, baseUrl });
    return false;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.error('[whatsapp] webhook returned an error', {
        eventType,
        baseUrl,
        target,
        status: res.status,
      });
    }
    return res.ok;
  } catch {
    console.error('[whatsapp] webhook request failed', { eventType, baseUrl, target });
    return false;
  }
}

export async function notifyWhatsAppWebhook(event: WhatsAppEvent): Promise<boolean> {
  let baseUrl: string | null;
  try {
    baseUrl = readConfiguredAppBaseUrl();
  } catch {
    baseUrl = null;
    console.warn('[whatsapp] APP_URL configuration is invalid', { eventType: event.type });
  }
  return postWhatsAppWebhook(
    event.type,
    { ...event, at: new Date().toISOString() },
    baseUrl,
  );
}
