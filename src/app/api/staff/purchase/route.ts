import { calcEarn } from '@/lib/loyalty';
import {
  cleanItems,
  findCustomer,
  guard,
  json,
  loadSettings,
  newCardToken,
} from '@/lib/api';
import { addDaysAsIsoDate, parseChronicRefills } from '@/lib/chronicRefills';
import { isValidCustomerName, normalizeCustomerName } from '@/lib/customerValidation';
import { normalizeEgyptPhone } from '@/lib/phone';
import { db } from '@/lib/supabase';
import {
  earnMessage,
  nextRewardGap,
  notifyWhatsAppWebhook,
  waMeLink,
} from '@/lib/whatsapp';

type PurchaseBody = {
  phone?: unknown;
  name?: unknown;
  pos_code?: unknown;
  amount?: unknown;
  items?: unknown;
  chronic?: unknown;
  exclude_medicine?: unknown;
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'خطأ غير متوقع';
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as PurchaseBody;
    const phone = normalizeEgyptPhone(typeof body.phone === 'string' ? body.phone : '');
    if (!phone) return json({ error: 'رقم الموبايل غير صحيح' }, 400);

    const items =
      Array.isArray(body.items) && body.items.length > 0 ? cleanItems(body.items) : null;
    const chronic = parseChronicRefills(body.chronic);

    let amount = Number(body.amount);
    let pointsEarned = 0;
    let result: { subtotal: number; eligible_amount: number; points_earned: number } | null =
      null;

    const settings = await loadSettings();
    const excludeMedicine =
      typeof body.exclude_medicine === 'boolean'
        ? body.exclude_medicine
        : settings.exclude_medicine;

    if (items) {
      result = calcEarn(items, { ...settings, exclude_medicine: excludeMedicine });
      amount = result.subtotal;
      pointsEarned = result.points_earned;
    } else {
      if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
        return json({ error: 'المبلغ غير صحيح' }, 400);
      }
      amount = Math.round(amount * 100) / 100;
      const eligible = amount;
      pointsEarned = Math.floor(eligible / (settings.egp_per_point || 10));
      result = { subtotal: amount, eligible_amount: eligible, points_earned: pointsEarned };
    }

    let customer = await findCustomer(phone);
    const sb = db();

    if (!customer) {
      const nm = typeof body.name === 'string' ? normalizeCustomerName(body.name) : '';
      if (!isValidCustomerName(nm)) {
        return json({ error: 'اكتب الاسم الأول واسم العائلة على الأقل.' }, 400);
      }
      const posCode =
        typeof body.pos_code === 'string'
          ? body.pos_code.trim().slice(0, 80) || null
          : null;
      const { data, error } = await sb
        .from('customers')
        .insert({
          phone,
          name: nm,
          pos_code: posCode,
          card_token: newCardToken(),
          points: pointsEarned,
          lifetime_egp: amount,
          last_earn_at: new Date().toISOString(),
        })
        .select('phone, name, card_token, points, lifetime_egp, pos_code')
        .single();
      if (error) throw new Error('تعذر حفظ العميل');
      customer = data;
    } else {
      const prevPoints = Number(customer.points ?? 0);
      const prevLife = Number(customer.lifetime_egp ?? 0);
      const patch: Record<string, string | number> = {
        points: prevPoints + pointsEarned,
        lifetime_egp: prevLife + amount,
        last_earn_at: new Date().toISOString(),
      };
      if (!customer.card_token) patch.card_token = newCardToken();

      const { data, error } = await sb
        .from('customers')
        .update(patch)
        .eq('phone', customer.phone)
        .eq('points', prevPoints)
        .select('phone, name, card_token, points, lifetime_egp, pos_code')
        .maybeSingle();
      if (error) throw new Error('تعذر تحديث النقاط');
      if (!data) return json({ error: 'بيانات العميل اتغيرت أثناء الحفظ. أعد المحاولة.' }, 409);
      customer = data;
    }

    let chronicSaved = 0;
    let refillsWarning: string | undefined;
    if (chronic.length > 0) {
      const rows = chronic.map((c) => ({
        customer_phone: customer.phone,
        medicine_name: c.medicine_name,
        duration_days: c.duration_days,
        next_refill_date: addDaysAsIsoDate(c.duration_days),
        reminded: false,
      }));
      const { error: refillErr } = await sb.from('chronic_refills').insert(rows);
      if (refillErr) {
        // Points already committed — return success so staff do not retry and double-credit.
        refillsWarning = 'تم حفظ النقاط، لكن تعذّر حفظ متابعة العلاج المزمن';
      } else {
        chronicSaved = chronic.length;
      }
    }

    const { data: rewards } = await sb
      .from('rewards')
      .select('name_ar, points_cost')
      .eq('active', true)
      .order('points_cost', { ascending: true });

    const balance = Number(customer.points ?? 0);
    const next = nextRewardGap(balance, rewards ?? []);
    const text = earnMessage({
      name: customer.name || 'عميلنا',
      amount,
      pointsEarned,
      balance,
      next,
    });
    const whatsapp_url = waMeLink(phone, text);
    await notifyWhatsAppWebhook({
      type: 'earn',
      phone,
      name: customer.name || 'عميلنا',
      amount,
      points_earned: pointsEarned,
      balance,
      text,
      url: whatsapp_url,
    });

    return json(
      {
        customer,
        result,
        points_earned: pointsEarned,
        whatsapp_url,
        next_reward: next,
        chronic_saved: chronicSaved,
        ...(refillsWarning ? { refillsWarning } : {}),
      },
      201,
    );
  } catch (err: unknown) {
    return json({ error: errorMessage(err) }, 400);
  }
}
