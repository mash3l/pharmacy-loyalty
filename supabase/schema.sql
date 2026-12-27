-- شغّل الملف ده من Supabase → SQL Editor. آمن لو اتشغّل أكتر من مرة.
-- نظام ولاء بسيط: نقاط + مكافآت (بدون discount_rules).

create extension if not exists pgcrypto;

-- ===== العملاء =====
create table if not exists customers (
  phone text primary key,
  name text,
  card_token text unique,
  points integer not null default 0 check (points >= 0),
  lifetime_egp numeric(12,2) not null default 0,
  whatsapp_consent boolean not null default false,
  whatsapp_opt_out boolean not null default false,
  last_earn_at timestamptz,
  created_at timestamptz not null default now()
);

alter table customers add column if not exists card_token text;
alter table customers add column if not exists lifetime_egp numeric(12,2) not null default 0;
alter table customers add column if not exists whatsapp_consent boolean not null default false;
alter table customers add column if not exists whatsapp_opt_out boolean not null default false;
alter table customers add column if not exists last_earn_at timestamptz;

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'customers_card_token_key'
  ) then
    alter table customers add constraint customers_card_token_key unique (card_token);
  end if;
exception when others then null;
end $$;

update customers
   set card_token = upper(encode(gen_random_bytes(5), 'hex'))
 where card_token is null;

-- ===== إعدادات الولاء =====
create table if not exists loyalty_settings (
  id integer primary key default 1 check (id = 1),
  egp_per_point numeric(12,2) not null default 10,
  exclude_medicine boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into loyalty_settings (id, egp_per_point, exclude_medicine)
values (1, 10, true)
on conflict (id) do nothing;

-- ===== المكافآت =====
create table if not exists rewards (
  id smallserial primary key,
  name_ar text not null,
  points_cost integer not null check (points_cost >= 1),
  kind text not null check (kind in ('delivery', 'percent', 'fixed')),
  value numeric(12,2) not null default 0,
  active boolean not null default true
);

insert into rewards (name_ar, points_cost, kind, value, active)
select * from (values
  ('توصيل مجاني', 50, 'delivery', 0::numeric, true),
  ('خصم 10%', 100, 'percent', 10::numeric, true),
  ('خصم 20 ج', 80, 'fixed', 20::numeric, true)
) v(name_ar, points_cost, kind, value, active)
where not exists (select 1 from rewards);

-- ===== قوالب رسائل الحملات =====
create table if not exists message_templates (
  id smallserial primary key,
  title text not null,
  segment text not null default 'all',
  body text not null,
  created_at timestamptz not null default now()
);

insert into message_templates (title, segment, body)
select * from (values
  (
    'ترحيب عام',
    'all',
    'مرحباً {الاسم}' || E'\n' || 'رصيدك الحالي {النقاط} نقطة.' || E'\n' || 'شاهدي مكافآتك من هنا:' || E'\n' || '{الرابط}'
  ),
  (
    'جاهزين للصرف',
    'ready',
    'مرحباً {الاسم}' || E'\n' || 'رصيدك {النقاط} نقطة ويغطي مكافأة جاهزة للصرف.' || E'\n' || 'افتحي كارتك:' || E'\n' || '{الرابط}'
  ),
  (
    'تذكير العملاء النايمين',
    'sleeping',
    'وحشتينا يا {الاسم}' || E'\n' || 'لسه عندك {النقاط} نقطة في كارت الولاء.' || E'\n' || 'ارجعي زوري الصيدلية أو افتحي كارتك:' || E'\n' || '{الرابط}'
  )
) v(title, segment, body)
where not exists (select 1 from message_templates);

-- ===== متابعة العلاج المزمن =====
create table if not exists chronic_refills (
  id bigserial primary key,
  customer_phone text not null references customers(phone) on delete cascade,
  medicine_name text not null,
  duration_days integer not null check (duration_days >= 1),
  next_refill_date date not null,
  reminded boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists chronic_refills_due_idx
  on chronic_refills (reminded, next_refill_date);

-- ===== الأمان: RLS بدون Policies → الوصول بمفتاح السيرفر فقط =====
alter table customers enable row level security;
alter table loyalty_settings enable row level security;
alter table rewards enable row level security;
alter table message_templates enable row level security;
alter table chronic_refills enable row level security;
