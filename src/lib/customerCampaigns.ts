import { normalizeEgyptPhone } from './phone';

export const SLEEPING_DAYS_THRESHOLD = 30;
export const VIP_MIN_SPENT_EGP = 1000;
export const ALMOST_READY_MARGIN = 15;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const BULK_SEND_DELAY_MIN_MS = 15_000;
export const BULK_SEND_DELAY_MAX_MS = 30_000;
export const CSV_CELL_NEWLINE_REPLACEMENT = ' | ';
export const CSV_SEP_LINE = 'sep=,';

export const TEMPLATE_NAME_VAR = '{الاسم}';
export const TEMPLATE_POINTS_VAR = '{النقاط}';
export const TEMPLATE_LINK_VAR = '{الرابط}';

export type CampaignSegment = 'all' | 'ready' | 'almost' | 'sleeping' | 'vip';

export type CampaignCustomer = {
  phone: string;
  name: string | null;
  card_token: string | null;
  pos_code?: string | null;
  points: number;
  lifetime_egp: number;
  last_earn_at: string | null;
  created_at: string;
  whatsapp_opt_out?: boolean;
};

export type CampaignReward = {
  id: number;
  name_ar: string;
  points_cost: number;
  active: boolean;
};

export type MessageTemplate = {
  id: number;
  title: string;
  segment: string;
  body: string;
  created_at?: string;
};

export type CustomerHubStats = {
  totalCustomers: number;
  readyCount: number;
  totalActivePoints: number;
};

const SEGMENT_LABELS: Record<CampaignSegment, string> = {
  all: 'الكل',
  ready: 'جاهزين للصرف',
  almost: 'قرّبوا يكسبوا',
  sleeping: 'عملاء نايمين',
  vip: 'VIP',
};

export function segmentLabel(segment: CampaignSegment): string {
  return SEGMENT_LABELS[segment];
}

export function minActiveRewardCost(rewards: CampaignReward[]): number | null {
  const active = rewards.filter((r) => r.active && r.points_cost > 0);
  if (active.length === 0) return null;
  return Math.min(...active.map((r) => r.points_cost));
}

function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  return (now.getTime() - ts) / MS_PER_DAY;
}

function isSleepingCustomer(customer: CampaignCustomer, now: Date): boolean {
  const sinceEarn = daysSince(customer.last_earn_at, now);
  if (sinceEarn !== null) return sinceEarn >= SLEEPING_DAYS_THRESHOLD;
  const sinceCreated = daysSince(customer.created_at, now);
  return sinceCreated !== null && sinceCreated >= SLEEPING_DAYS_THRESHOLD;
}

function matchesSegment(
  customer: CampaignCustomer,
  segment: CampaignSegment,
  minCost: number | null,
  now: Date,
): boolean {
  const points = Number(customer.points ?? 0);
  const spent = Number(customer.lifetime_egp ?? 0);

  switch (segment) {
    case 'all':
      return true;
    case 'ready':
      return minCost !== null && points >= minCost;
    case 'almost':
      if (minCost === null || points >= minCost) return false;
      return minCost - points <= ALMOST_READY_MARGIN;
    case 'sleeping':
      return isSleepingCustomer(customer, now);
    case 'vip':
      return spent >= VIP_MIN_SPENT_EGP;
    default:
      return true;
  }
}

function matchesSearch(customer: CampaignCustomer, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = (customer.name || '').toLowerCase();
  const posCode = (customer.pos_code || '').toLowerCase();
  const phoneDigits = customer.phone.replace(/\D/g, '');
  const queryDigits = q.replace(/\D/g, '');
  if (name.includes(q)) return true;
  if (posCode.includes(q)) return true;
  if (queryDigits.length >= 3 && phoneDigits.includes(queryDigits)) return true;
  return false;
}

export function filterCustomersBySegment(
  customers: CampaignCustomer[],
  segment: CampaignSegment,
  rewards: CampaignReward[],
  searchQuery = '',
  now = new Date(),
): CampaignCustomer[] {
  const minCost = minActiveRewardCost(rewards);
  return customers.filter(
    (c) => matchesSegment(c, segment, minCost, now) && matchesSearch(c, searchQuery),
  );
}

export function computeHubStats(
  customers: CampaignCustomer[],
  rewards: CampaignReward[],
): CustomerHubStats {
  const minCost = minActiveRewardCost(rewards);
  const readyCount =
    minCost === null
      ? 0
      : customers.filter((c) => Number(c.points ?? 0) >= minCost).length;
  const totalActivePoints = customers.reduce((sum, c) => sum + Number(c.points ?? 0), 0);
  return {
    totalCustomers: customers.length,
    readyCount,
    totalActivePoints,
  };
}

export function renderTemplateMessage(
  body: string,
  customer: CampaignCustomer,
  baseUrl: string,
): string {
  const link = customer.card_token
    ? `${baseUrl.replace(/\/$/, '')}/card/${encodeURIComponent(customer.card_token)}`
    : baseUrl;
  return body
    .split(TEMPLATE_NAME_VAR)
    .join(customer.name?.trim() || 'عميلنا')
    .split(TEMPLATE_POINTS_VAR)
    .join(String(Number(customer.points ?? 0)))
    .split(TEMPLATE_LINK_VAR)
    .join(link);
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const intl = normalizeEgyptPhone(phone);
  if (!intl) return '';
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
}

function flattenCsvCell(value: string): string {
  return value.replace(/\r\n|\r|\n/g, CSV_CELL_NEWLINE_REPLACEMENT);
}

function csvEscape(value: string): string {
  const safe = flattenCsvCell(value).replace(/"/g, '""');
  return `"${safe}"`;
}

function excelTextCell(value: string): string {
  return `="${value.replace(/"/g, '""')}"`;
}

export function buildCustomersCsv(
  customers: CampaignCustomer[],
  messageBody: string,
  baseUrl: string,
): string {
  const header = [
    'الاسم',
    'الموبايل',
    'كود العميل',
    'النقاط',
    'إجمالي المشتريات',
    'رابط الكارت',
    'الرسالة',
  ];
  const rows = customers.map((c) => {
    const link = c.card_token
      ? `${baseUrl.replace(/\/+$/, '')}/card/${encodeURIComponent(c.card_token)}`
      : '';
    const message = renderTemplateMessage(messageBody, c, baseUrl);
    const phone = normalizeEgyptPhone(c.phone) || c.phone;
    const posCode = c.pos_code ?? '';
    return [
      c.name ?? '',
      excelTextCell(phone),
      /^\d{12,}$/.test(posCode) ? excelTextCell(posCode) : posCode,
      String(Number(c.points ?? 0)),
      Number(c.lifetime_egp ?? 0).toFixed(2),
      link,
      message,
    ].map(csvEscape);
  });
  const lines = [CSV_SEP_LINE, header.map(csvEscape).join(','), ...rows.map((r) => r.join(','))];
  return `\uFEFF${lines.join('\n')}`;
}

export function randomBulkSendDelayMs(
  minMs = BULK_SEND_DELAY_MIN_MS,
  maxMs = BULK_SEND_DELAY_MAX_MS,
): number {
  const span = Math.max(0, maxMs - minMs);
  return minMs + Math.floor(Math.random() * (span + 1));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const content = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
