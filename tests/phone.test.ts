import assert from 'node:assert/strict';
import { egyptPhoneLocalForm, normalizeEgyptPhone, normalizePhone } from '../src/lib/phone';

assert.equal(normalizeEgyptPhone('01012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('201012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('+20 101 234 5678'), '201012345678');
assert.equal(normalizeEgyptPhone('00201012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('bad'), '');
assert.equal(normalizePhone('01012345678'), '201012345678');
assert.equal(normalizePhone('xx'), null);
assert.equal(egyptPhoneLocalForm('201012345678'), '01012345678');

console.log('✔ اختبارات توحيد رقم الموبايل نجحت');
