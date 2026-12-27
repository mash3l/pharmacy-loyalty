/** روابط ورسائل واتساب عربية + إشعار webhook اختياري. */

import { normalizeEgyptPhone } from './phone';

export type RewardHint = { name_ar: string; points_cost: number };

export function appBaseUrl() {
  const raw = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  return raw.replace(/\/$/, '');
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

/** يرسل للـ webhook لو WHATSAPP_WEBHOOK_URL مضبوط — لا يرمي خطأ للواجهة. */
export async function notifyWhatsAppWebhook(event: WhatsAppEvent): Promise<boolean> {
  const endpoint = process.env.WHATSAPP_WEBHOOK_URL;
  if (!endpoint) return false;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...event, at: new Date().toISOString() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
