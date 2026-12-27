export type CartItem = {
  name?: string;
  price: number;
  qty: number;
  is_medicine?: boolean;
};

export type LoyaltySettings = {
  egp_per_point: number;
  exclude_medicine: boolean;
};

export type CalcResult = {
  subtotal: number;
  eligible_amount: number;
  points_earned: number;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const DEFAULT_SETTINGS: LoyaltySettings = {
  egp_per_point: 10,
  exclude_medicine: true,
};

/** حساب النقاط من السلة حسب إعدادات الولاء (بدون خصومات تدريجية). */
export function calcEarn(items: CartItem[], settings: LoyaltySettings = DEFAULT_SETTINGS): CalcResult {
  for (const it of items) {
    if (!(it.price >= 0) || !(it.qty > 0)) throw new Error('سعر أو كمية غير صحيحة في أحد الأصناف');
  }
  const subtotal = r2(items.reduce((a, i) => a + i.price * i.qty, 0));
  const eligible_amount = r2(
    settings.exclude_medicine
      ? items.filter((i) => !i.is_medicine).reduce((a, i) => a + i.price * i.qty, 0)
      : subtotal,
  );
  const egp = Number(settings.egp_per_point) > 0 ? Number(settings.egp_per_point) : 10;
  const points_earned = Math.floor(eligible_amount / egp);
  return { subtotal, eligible_amount, points_earned };
}

/** حساب بسيط من مبلغ واحد (نقطة البيع السريعة). */
export function calcEarnFromAmount(
  amount: number,
  settings: LoyaltySettings = DEFAULT_SETTINGS,
): CalcResult {
  if (!(amount > 0) || !Number.isFinite(amount)) throw new Error('المبلغ غير صحيح');
  const subtotal = r2(amount);
  const egp = Number(settings.egp_per_point) > 0 ? Number(settings.egp_per_point) : 10;
  const points_earned = Math.floor(subtotal / egp);
  return { subtotal, eligible_amount: subtotal, points_earned };
}
