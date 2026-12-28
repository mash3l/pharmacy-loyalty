import assert from 'node:assert/strict';
import { isValidCustomerName, normalizeCustomerName } from '../src/lib/customerValidation';
import { buildCustomerSearchFilters } from '../src/lib/customerSearch';
import {
  egyptPhoneLocalForm,
  normalizeEgyptPhone,
  normalizeEgyptPhoneSearch,
  normalizePhone,
} from '../src/lib/phone';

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
assert.deepEqual(normalizeEgyptPhoneSearch('0104'), {
  digits: '0104',
  variants: ['0104', '20104'],
});
assert.deepEqual(normalizeEgyptPhoneSearch('20104'), {
  digits: '20104',
  variants: ['20104', '0104'],
});
assert.deepEqual(normalizeEgyptPhoneSearch('+20104'), {
  digits: '20104',
  variants: ['20104', '0104'],
});
const localSearch = normalizeEgyptPhoneSearch('01012345678').variants.sort();
const internationalSearch = normalizeEgyptPhoneSearch('201012345678').variants.sort();
const plusSearch = normalizeEgyptPhoneSearch('+201012345678').variants.sort();
assert.deepEqual(localSearch, internationalSearch);
assert.deepEqual(localSearch, plusSearch);
assert.deepEqual(normalizeEgyptPhoneSearch('0020104'), {
  digits: '0020104',
  variants: ['0020104', '20104', '0104'],
});
assert.deepEqual(normalizeEgyptPhoneSearch('104'), {
  digits: '104',
  variants: ['104', '20104', '0104'],
});
assert.equal(normalizeEgyptPhoneSearch('+20 10-4').digits, '20104');
assert.deepEqual(normalizeEgyptPhoneSearch('0127211176'), {
  digits: '0127211176',
  variants: ['0127211176', '20127211176'],
});
assert.deepEqual(normalizeEgyptPhoneSearch('+20 12 7211 176'), {
  digits: '20127211176',
  variants: ['20127211176', '0127211176'],
});
const partialPhoneFilters = buildCustomerSearchFilters('0127211176');
assert.ok(partialPhoneFilters.includes('phone.ilike.*0127211176*'));
assert.ok(partialPhoneFilters.includes('phone.ilike.*20127211176*'));
assert.ok(partialPhoneFilters.every((filter) => !filter.startsWith('phone.ilike.*+')));
assert.ok(buildCustomerSearchFilters('منى أحمد').some((filter) => filter.startsWith('name.ilike.')));
assert.ok(buildCustomerSearchFilters('PHARM-42').some((filter) => filter.startsWith('pos_code.ilike.')));
for (const prefix of ['10', '11', '12', '15']) {
  const { variants } = normalizeEgyptPhoneSearch(prefix);
  assert.ok(variants.includes(`20${prefix}`));
  assert.ok(variants.includes(`0${prefix}`));
}
assert.equal(normalizeCustomerName('  منى   أحمد  '), 'منى أحمد');
assert.equal(isValidCustomerName('منى أحمد'), true);
assert.equal(isValidCustomerName('منى عبد الله'), true);
assert.equal(isValidCustomerName('منى'), false);
assert.equal(isValidCustomerName('منى 123'), false);

console.log('✔ اختبارات توحيد رقم الموبايل نجحت');
