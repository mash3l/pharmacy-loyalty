import assert from 'node:assert/strict';
import { calcEarn } from '../src/lib/loyalty';

const cart = (n: number, med = 0) => [
  { name: 'منتج', price: n, qty: 1 },
  ...(med ? [{ name: 'دواء', price: med, qty: 1, is_medicine: true }] : []),
];

// 1) كل 10 ج = 1 نقطة
assert.equal(calcEarn(cart(100), { egp_per_point: 10, exclude_medicine: true }).points_earned, 10);
assert.equal(calcEarn(cart(99), { egp_per_point: 10, exclude_medicine: true }).points_earned, 9);

// 2) استبعاد الأدوية من النقاط
const r2 = calcEarn(cart(100, 50), { egp_per_point: 10, exclude_medicine: true });
assert.equal(r2.subtotal, 150);
assert.equal(r2.eligible_amount, 100);
assert.equal(r2.points_earned, 10);

// 3) بدون استبعاد الأدوية
const r3 = calcEarn(cart(100, 50), { egp_per_point: 10, exclude_medicine: false });
assert.equal(r3.eligible_amount, 150);
assert.equal(r3.points_earned, 15);

// 4) كمية × سعر
assert.equal(
  calcEarn([{ price: 25, qty: 4 }], { egp_per_point: 10, exclude_medicine: true }).points_earned,
  10,
);

// 5) سعر أو كمية غير صحيحة
assert.throws(() => calcEarn([{ price: -1, qty: 1 }]));
assert.throws(() => calcEarn([{ price: 10, qty: 0 }]));

console.log('✔ كل اختبارات حساب النقاط نجحت');
