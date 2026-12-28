import assert from 'node:assert/strict';
import { isValidCustomerName, normalizeCustomerName } from '../src/lib/customerValidation';
import { egyptPhoneLocalForm, normalizeEgyptPhone, normalizePhone } from '../src/lib/phone';

assert.equal(normalizeEgyptPhone('01012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('201012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('+20 101 234 5678'), '201012345678');
assert.equal(normalizeEgyptPhone('00201012345678'), '201012345678');
assert.equal(normalizeEgyptPhone('+20 (10) 1234-5678'), '201012345678');
assert.equal(normalizeEgyptPhone('٠١٠١٢٣٤٥٦٧٨'), '201012345678');
assert.equal(normalizeEgyptPhone('bad'), '');
assert.equal(normalizeEgyptPhone('abc01012345678'), '');
assert.equal(normalizeEgyptPhone('+ +201012345678'), '');
assert.equal(normalizePhone('01012345678'), '201012345678');
assert.equal(normalizePhone('xx'), null);
assert.equal(egyptPhoneLocalForm('201012345678'), '01012345678');
assert.equal(normalizeCustomerName('  منى   أحمد  '), 'منى أحمد');
assert.equal(isValidCustomerName('منى أحمد'), true);
assert.equal(isValidCustomerName('منى عبد الله'), true);
assert.equal(isValidCustomerName('منى'), false);
assert.equal(isValidCustomerName('منى 123'), false);

console.log('✔ اختبارات توحيد رقم الموبايل نجحت');
