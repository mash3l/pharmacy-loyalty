/**
 * يوحّد أي رقم مصري إلى الصيغة الدولية `201XXXXXXXXX`.
 * يعيد سلسلة فارغة إذا لم يكن الرقم صالحاً.
 */
export function normalizeEgyptPhone(raw: string): string {
  const localized = (raw || '').replace(/[٠-٩۰-۹]/g, (digit) => {
    const zero = digit >= '۰' ? 0x06f0 : 0x0660;
    return String(digit.charCodeAt(0) - zero);
  });
  const compact = localized.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return '';

  let digits = compact.replace(/^\+/, '');

  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('020') && digits.length === 13) digits = digits.slice(1);

  if (digits.startsWith('01') && digits.length === 11) {
    digits = `2${digits}`;
  } else if (digits.length === 10 && digits.startsWith('1')) {
    digits = `20${digits}`;
  }

  return /^201[0125]\d{8}$/.test(digits) ? digits : '';
}

export function normalizeEgyptPhoneSearch(input: string): {
  digits: string;
  variants: string[];
} {
  const localized = input.replace(/[٠-٩۰-۹]/g, (digit) => {
    const zero = digit >= '۰' ? 0x06f0 : 0x0660;
    return String(digit.charCodeAt(0) - zero);
  });
  const digits = localized.replace(/\D/g, '');
  const variants = new Set([digits]);

  if (digits.startsWith('0020')) {
    variants.add(digits.slice(2));
    variants.add(`0${digits.slice(4)}`);
  } else if (digits.startsWith('01')) {
    variants.add(`2${digits}`);
  } else if (digits.startsWith('201')) {
    variants.add(`0${digits.slice(2)}`);
  } else if (/^(10|11|12|15)/.test(digits)) {
    variants.add(`20${digits}`);
    variants.add(`0${digits}`);
  }

  return { digits, variants: [...variants].filter(Boolean) };
}

/** توافق خلفي: يعيد الرقم الموحّد أو null لو غير صالح. */
export function normalizePhone(input: string): string | null {
  const normalized = normalizeEgyptPhone(input);
  return normalized || null;
}

/** صيغة محلية `01XXXXXXXXX` للبحث عن سجلات قديمة. */
export function egyptPhoneLocalForm(intlOrRaw: string): string {
  const intl = normalizeEgyptPhone(intlOrRaw);
  if (!intl) return '';
  return `0${intl.slice(2)}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return phone;
  return `${digits.slice(0, 3)}••••${digits.slice(-3)}`;
}
