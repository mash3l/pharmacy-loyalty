export const DEFAULT_CHRONIC_DURATION_DAYS = 30;
export const REFILL_DUE_WINDOW_DAYS = 3;

export type ChronicRefillInput = {
  medicine_name: string;
  duration_days: number;
};

export type ChronicRefillRow = {
  id: number;
  customer_phone: string;
  medicine_name: string;
  duration_days: number;
  next_refill_date: string;
  reminded: boolean;
  customer_name?: string | null;
};

type RawChronicItem = {
  medicine_name?: unknown;
  name?: unknown;
  duration_days?: unknown;
};

export function addDaysAsIsoDate(days: number, from = new Date()): string {
  const date = new Date(from);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function parseChronicRefills(raw: unknown): ChronicRefillInput[] {
  if (!Array.isArray(raw)) return [];
  const result: ChronicRefillInput[] = [];
  for (const item of raw as RawChronicItem[]) {
    const medicine_name =
      typeof item.medicine_name === 'string'
        ? item.medicine_name.trim().slice(0, 120)
        : typeof item.name === 'string'
          ? item.name.trim().slice(0, 120)
          : '';
    const duration_days = Number(item.duration_days);
    if (!medicine_name) continue;
    if (!Number.isFinite(duration_days) || duration_days < 1) continue;
    result.push({ medicine_name, duration_days: Math.floor(duration_days) });
  }
  return result;
}

export function isRefillDueSoon(
  nextRefillDate: string,
  now = new Date(),
  windowDays = REFILL_DUE_WINDOW_DAYS,
): boolean {
  const due = Date.parse(`${nextRefillDate}T12:00:00`);
  if (Number.isNaN(due)) return false;
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  const limit = new Date(today);
  limit.setDate(limit.getDate() + windowDays);
  return due <= limit.getTime();
}

export function formatRefillDate(isoDate: string): string {
  const ts = Date.parse(`${isoDate}T12:00:00`);
  if (Number.isNaN(ts)) return isoDate;
  return new Date(ts).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function buildRefillReminderMessage(
  customerName: string | null | undefined,
  medicineName: string,
  nextRefillDate: string,
): string {
  const name = customerName?.trim() || 'عميلنا';
  const dateLabel = formatRefillDate(nextRefillDate);
  return [
    `مرحباً ${name}`,
    `تذكير بتجديد دواء «${medicineName}».`,
    `موعد التجديد: ${dateLabel}.`,
    'ممكن تمرّي على الصيدلية للتجديد عندك.',
  ].join('\n');
}
