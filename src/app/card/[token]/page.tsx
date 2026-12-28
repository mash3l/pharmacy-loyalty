import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/lib/supabase';
import PointsProgressChart from '@/components/PointsProgressChart';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const safeToken = decodeURIComponent(token || '').trim();
  return { title: `كارت الولاء · ${safeToken.slice(0, 4)}…` };
}

function rewardDesc(kind: string, value: number) {
  if (kind === 'delivery') return 'توصيل مجاني';
  if (kind === 'percent') return `خصم ${Number(value ?? 0)}%`;
  return `خصم ${Number(value ?? 0)} ج`;
}

export default async function CardPage({ params }: Props) {
  const { token } = await params;
  const rawCode = decodeURIComponent(token || '').trim();
  if (rawCode.length < 6) notFound();

  const sb = db();

  // 1) مطابقة مباشرة أولاً
  let { data: customer } = await sb
    .from('customers')
    .select('phone, name, card_token, points, lifetime_egp')
    .eq('card_token', rawCode)
    .maybeSingle();

  // 2) لو مفيش نتيجة، جرب مطابقة غير حساسة لحالة الأحرف (UPPER / lower / case-insensitive)
  if (!customer) {
    const { data: fallbackCustomer } = await sb
      .from('customers')
      .select('phone, name, card_token, points, lifetime_egp')
      .ilike('card_token', rawCode)
      .maybeSingle();
    customer = fallbackCustomer;
  }

  if (!customer) notFound();

  const { data: rewards } = await sb
    .from('rewards')
    .select('id, name_ar, points_cost, kind, value, active')
    .eq('active', true)
    .order('points_cost', { ascending: true });

  const list = rewards ?? [];
  const points = Number(customer.points ?? 0);
  const name = customer.name || 'عميلنا العزيز';
  const readyReward = list.some((reward) => points >= Number(reward.points_cost));
  const nextRewardGap = list
    .map((reward) => Number(reward.points_cost) - points)
    .filter((gap) => gap > 0)
    .sort((a, b) => a - b)[0];

  return (
    <main className="public-shell">
      <section className="public-card">
        <p className="public-kicker">كارت الولاء</p>
        <h1 className="public-brand">أهلاً {name}</h1>
        <p className="public-lead">رصيدك الحالي جاهز للصرف على المكافآت المتاحة.</p>

        <div className="card-points-hero">
          <span className="card-points-num">{points}</span>
          <span className="card-points-label">نقطة</span>
        </div>

        <PointsProgressChart points={points} rewards={list} />

        <h2 className="card-section-title">المكافآت المتاحة</h2>
        {list.length > 0 &&
          (readyReward ? (
            <p className="progress-ready-badge">لديك مكافأة جاهزة للصرف!</p>
          ) : nextRewardGap !== undefined ? (
            <p className="muted">فاضلك {nextRewardGap} نقطة على أقرب مكافأة.</p>
          ) : null)}
        {list.length === 0 ? (
          <p className="muted">لا توجد مكافآت مفعّلة حالياً.</p>
        ) : (
          <ul className="reward-list">
            {list.map((r) => {
              const ready = points >= Number(r.points_cost);
              return (
                <li key={r.id} className={ready ? 'ready' : ''}>
                  <div>
                    <strong>{r.name_ar}</strong>
                    <div className="muted">{rewardDesc(r.kind, Number(r.value))}</div>
                  </div>
                  <div className="reward-meta">
                    <span>{r.points_cost} نقطة</span>
                    {ready && <span className="progress-ready-badge">جاهزة للصرف</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="muted card-footer-note">
          اعرضي الكارت عند الصيدلية لصرف المكافأة أو إضافة نقاط.
        </p>
      </section>
    </main>
  );
}