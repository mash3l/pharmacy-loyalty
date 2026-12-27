import { findCustomer, guard, json } from '@/lib/api';
import { normalizeEgyptPhone } from '@/lib/phone';
import { db } from '@/lib/supabase';
import {
  notifyWhatsAppWebhook,
  redeemMessage,
  waMeLink,
} from '@/lib/whatsapp';

type RedeemBody = {
  phone?: unknown;
  reward_id?: unknown;
  rewardId?: unknown;
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'تعذر الاستبدال';
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as RedeemBody;
    const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');
    const rewardId = Number(body.reward_id ?? body.rewardId);

    if (!phone) return json({ error: 'رقم الموبايل غير صحيح' }, 400);
    if (!Number.isFinite(rewardId)) return json({ error: 'مكافأة غير صحيحة' }, 400);

    const customer = await findCustomer(phone);
    if (!customer) return json({ error: 'العميل غير موجود' }, 404);

    const { data: reward, error: rErr } = await db()
      .from('rewards')
      .select('id, name_ar, points_cost, kind, value, active')
      .eq('id', rewardId)
      .maybeSingle();

    if (rErr) throw new Error('تعذر تحميل المكافأة');
    if (!reward || !reward.active) return json({ error: 'المكافأة غير متاحة' }, 404);

    const cost = Number(reward.points_cost);
    const bal = Number(customer.points ?? 0);
    if (bal < cost) return json({ error: 'النقاط غير كافية' }, 409);

    const { data: updated, error: uErr } = await db()
      .from('customers')
      .update({ points: bal - cost })
      .eq('phone', customer.phone)
      .eq('points', bal)
      .select('phone, name, card_token, points')
      .maybeSingle();

    if (uErr) throw new Error('تعذر تحديث الرصيد');
    if (!updated) return json({ error: 'بيانات العميل اتغيرت أثناء الاستبدال. أعد المحاولة.' }, 409);

    const text = redeemMessage({
      name: updated.name || customer.name || 'عميلنا',
      rewardName: reward.name_ar,
      balance: Number(updated.points),
    });
    const whatsapp_url = waMeLink(phone, text);
    await notifyWhatsAppWebhook({
      type: 'redeem',
      phone,
      name: updated.name || 'عميلنا',
      reward: reward.name_ar,
      balance: Number(updated.points),
      text,
      url: whatsapp_url,
    });

    return json({
      customer: updated,
      reward: {
        id: reward.id,
        name_ar: reward.name_ar,
        kind: reward.kind,
        value: reward.value,
        points_cost: reward.points_cost,
      },
      points: updated.points,
      whatsapp_url,
    });
  } catch (err: unknown) {
    return json({ error: errorMessage(err) }, 500);
  }
}
