const CUSTOMER_NAME_MAX_LENGTH = 80;
const NAME_PART = String.raw`\p{L}[\p{L}\p{M}]*`;
const CUSTOMER_NAME_PATTERN = new RegExp(`^${NAME_PART}(?:[ '-]${NAME_PART})*$`, 'u');

export function normalizeCustomerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function isValidCustomerName(name: string): boolean {
  const normalized = normalizeCustomerName(name);
  return (
    normalized.length <= CUSTOMER_NAME_MAX_LENGTH &&
    normalized.split(' ').length >= 2 &&
    CUSTOMER_NAME_PATTERN.test(normalized)
  );
}
