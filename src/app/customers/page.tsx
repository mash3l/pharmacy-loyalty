import { redirect } from 'next/navigation';
import { isStaff } from '@/lib/auth';
import { db } from '@/lib/supabase';
import Nav from '@/components/Nav';
import CustomersHub from '@/components/CustomersHub';
import {
  addDaysAsIsoDate,
  REFILL_DUE_WINDOW_DAYS,
  type ChronicRefillRow,
} from '@/lib/chronicRefills';
import type {
  CampaignCustomer,
  CampaignReward,
  MessageTemplate,
} from '@/lib/customerCampaigns';
import { appBaseUrl } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

const CUSTOMERS_PAGE_LIMIT = 500;
const REFILLS_FETCH_LIMIT = 200;

type RefillJoinRow = {
  id: number;
  customer_phone: string;
  medicine_name: string;
  duration_days: number;
  next_refill_date: string;
  reminded: boolean;
  customers: { name: string | null } | { name: string | null }[] | null;
};

function mapRefillRow(row: RefillJoinRow): ChronicRefillRow {
  const joined = row.customers;
  const customerName = Array.isArray(joined) ? joined[0]?.name ?? null : joined?.name ?? null;
  return {
    id: row.id,
    customer_phone: row.customer_phone,
    medicine_name: row.medicine_name,
    duration_days: row.duration_days,
    next_refill_date: row.next_refill_date,
    reminded: row.reminded,
    customer_name: customerName,
  };
}

export default async function CustomersPage() {
  if (!(await isStaff())) redirect('/login');

  const sb = db();
  const dueThresholdIso = addDaysAsIsoDate(REFILL_DUE_WINDOW_DAYS);
  const [customersRes, rewardsRes, templatesRes, refillsRes] = await Promise.all([
    sb
      .from('customers')
      .select(
        'phone, name, card_token, points, lifetime_egp, pos_code, last_earn_at, created_at, whatsapp_opt_out',
      )
      .order('created_at', { ascending: false })
      .limit(CUSTOMERS_PAGE_LIMIT),
    sb
      .from('rewards')
      .select('id, name_ar, points_cost, active')
      .eq('active', true)
      .order('points_cost', { ascending: true }),
    sb
      .from('message_templates')
      .select('id, title, segment, body, created_at')
      .order('id', { ascending: true }),
    sb
      .from('chronic_refills')
      .select(
        'id, customer_phone, medicine_name, duration_days, next_refill_date, reminded, customers(name)',
      )
      .eq('reminded', false)
      .lte('next_refill_date', dueThresholdIso)
      .order('next_refill_date', { ascending: true })
      .limit(REFILLS_FETCH_LIMIT),
  ]);

  const loadError =
    customersRes.error?.message ||
    rewardsRes.error?.message ||
    templatesRes.error?.message ||
    refillsRes.error?.message ||
    '';

  const customers = (customersRes.data ?? []) as CampaignCustomer[];
  const rewards = (rewardsRes.data ?? []) as CampaignReward[];
  const templates = (templatesRes.data ?? []) as MessageTemplate[];

  const refillRows = ((refillsRes.data ?? []) as RefillJoinRow[]).map(mapRefillRow);

  return (
    <>
      <Nav />
      <div className="wrap">
        {loadError ? (
          <p className="err" role="alert">
            تعذر تحميل بيانات العملاء. حاولي مرة أخرى.
          </p>
        ) : (
          <CustomersHub
            customers={customers}
            rewards={rewards}
            templates={templates}
            refills={refillRows}
            publicBaseUrl={appBaseUrl()}
          />
        )}
      </div>
    </>
  );
}
