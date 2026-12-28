import assert from 'node:assert/strict';
import {
  ALMOST_READY_MARGIN,
  buildCustomersCsv,
  filterCustomersBySegment,
  minActiveRewardCost,
  renderTemplateMessage,
  VIP_MIN_SPENT_EGP,
  type CampaignCustomer,
  type CampaignReward,
} from '../src/lib/customerCampaigns';

const rewards: CampaignReward[] = [
  { id: 1, name_ar: 'توصيل', points_cost: 50, active: true },
  { id: 2, name_ar: 'خصم', points_cost: 100, active: true },
];

const now = new Date('2026-06-01T12:00:00.000Z');

const customers: CampaignCustomer[] = [
  {
    phone: '201011111111',
    name: 'سارة',
    card_token: 'ABCDE12345',
    pos_code: 'PHARM-001',
    points: 60,
    lifetime_egp: 200,
    last_earn_at: '2026-05-20T12:00:00.000Z',
    created_at: '2026-01-01T12:00:00.000Z',
  },
  {
    phone: '201022222222',
    name: 'منى',
    card_token: 'FGHIJ67890',
    points: 20,
    lifetime_egp: VIP_MIN_SPENT_EGP,
    last_earn_at: '2025-01-01T12:00:00.000Z',
    created_at: '2025-01-01T12:00:00.000Z',
  },
  {
    phone: '201033333333',
    name: 'نورا',
    card_token: null,
    points: 50 - ALMOST_READY_MARGIN,
    lifetime_egp: 50,
    last_earn_at: '2026-05-28T12:00:00.000Z',
    created_at: '2026-05-01T12:00:00.000Z',
  },
];

assert.equal(minActiveRewardCost(rewards), 50);
assert.equal(filterCustomersBySegment(customers, 'ready', rewards, '', now).length, 1);
assert.equal(filterCustomersBySegment(customers, 'almost', rewards, '', now).length, 1);
assert.equal(filterCustomersBySegment(customers, 'sleeping', rewards, '', now).length, 1);
assert.equal(filterCustomersBySegment(customers, 'vip', rewards, '', now).length, 1);
assert.equal(filterCustomersBySegment(customers, 'all', rewards, '1111', now)[0].name, 'سارة');
assert.equal(filterCustomersBySegment(customers, 'all', rewards, 'pharm-001', now)[0].name, 'سارة');

const msg = renderTemplateMessage('مرحباً {الاسم} — {النقاط} — {الرابط}', customers[0], 'http://x');
assert.ok(msg.includes('سارة'));
assert.ok(msg.includes('60'));
assert.ok(msg.includes('/card/ABCDE12345'));

const csv = buildCustomersCsv(
  customers.slice(0, 1),
  'مرحباً {الاسم}\nسطر ثاني',
  'http://x',
);
assert.ok(csv.startsWith('\uFEFF'));
assert.ok(csv.includes('sep=,'));
assert.ok(csv.includes('سارة'));
assert.ok(csv.includes(' | '));
assert.ok(!csv.split('\n').slice(2).join('\n').includes('\nمرحباً'));

console.log('✔ اختبارات شرائح العملاء والحملات نجحت');
