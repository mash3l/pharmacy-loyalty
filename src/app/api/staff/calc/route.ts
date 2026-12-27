import { calcEarn } from '@/lib/loyalty';
import { cleanItems, findCustomer, guard, json, loadSettings, normalizePhone } from '@/lib/api';

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  try {
    const body = await req.json();
    const items = cleanItems(body.items);
    const phone = normalizePhone(body.phone);
    const [customer, settings] = await Promise.all([findCustomer(phone), loadSettings()]);
    const result = calcEarn(items, settings);
    return json({
      result,
      settings,
      customer: customer
        ? { name: customer.name, phone: customer.phone, points: customer.points }
        : null,
      is_new: Boolean(phone && !customer),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'خطأ غير متوقع';
    return json({ error: message }, 400);
  }
}
