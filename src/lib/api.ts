import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { guard as staffGuard } from './auth';
import { db } from './supabase';
import {
  egyptPhoneLocalForm,
  normalizeEgyptPhone,
  normalizePhone as validatePhone,
} from './phone';
import { DEFAULT_SETTINGS, type LoyaltySettings } from './loyalty';

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

export const guard = staffGuard;

export const normalizePhone = (raw: unknown): string | null =>
  typeof raw === 'string' ? validatePhone(raw) : null;

export type CustomerRow = {
  phone: string;
  name: string | null;
  card_token: string | null;
  pos_code?: string | null;
  points: number;
  lifetime_egp: number;
  whatsapp_consent?: boolean;
  last_earn_at?: string | null;
  created_at?: string;
};

type CartLineInput = {
  name?: unknown;
  price?: unknown;
  qty?: unknown;
  is_medicine?: unknown;
};

export async function findCustomer(phone: string | null): Promise<CustomerRow | null> {
  if (!phone) return null;
  const intl = normalizeEgyptPhone(phone);
  if (!intl) return null;
  const local = egyptPhoneLocalForm(intl);

  const { data, error } = await db()
    .from('customers')
    .select(
      'phone, name, card_token, points, lifetime_egp, pos_code, whatsapp_consent, last_earn_at, created_at',
    )
    .or(`phone.eq.${intl},phone.eq.${local}`)
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as CustomerRow | null) ?? null;
}

export async function loadSettings(): Promise<LoyaltySettings> {
  const { data, error } = await db()
    .from('loyalty_settings')
    .select('egp_per_point, exclude_medicine')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { ...DEFAULT_SETTINGS };
  return {
    egp_per_point: Number(data.egp_per_point ?? DEFAULT_SETTINGS.egp_per_point),
    exclude_medicine: Boolean(data.exclude_medicine ?? DEFAULT_SETTINGS.exclude_medicine),
  };
}

export function cleanItems(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('السلة فاضية');
  return (raw as CartLineInput[]).map((x) => ({
    name: typeof x?.name === 'string' ? x.name.slice(0, 120) : '',
    price: Number(x?.price),
    qty: Number(x?.qty),
    is_medicine: Boolean(x?.is_medicine),
  }));
}

export function newCardToken() {
  return randomBytes(16).toString('hex');
}
