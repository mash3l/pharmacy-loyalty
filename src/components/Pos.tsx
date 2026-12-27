'use client';

import { useEffect, useMemo, useState } from 'react';
import PointsProgressChart from '@/components/PointsProgressChart';

type Line = { name: string; price: string; qty: string; is_medicine: boolean };
type ChronicLine = { medicine_name: string; duration_days: string };

type Reward = {
  id: number;
  name_ar: string;
  points_cost: number;
  kind: string;
  value: number;
  active: boolean;
};

type CustomerInfo = {
  name: string | null;
  phone: string;
  points: number;
  card_token?: string | null;
};

type RecentCustomer = CustomerInfo & { created_at?: string };

const emptyLine = (): Line => ({ name: '', price: '', qty: '1', is_medicine: false });
const emptyChronic = (): ChronicLine => ({ medicine_name: '', duration_days: '30' });
const egp = (n: number) => `${Number(n).toFixed(2)} ج`;

function rewardDesc(r: Reward): string {
  if (r.kind === 'delivery') return 'توصيل مجاني';
  if (r.kind === 'percent') return `خصم ${Number(r.value ?? 0)}%`;
  return `خصم ${Number(r.value ?? 0)} ج`;
}

export default function Pos() {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [excludeMedicine, setExcludeMedicine] = useState(true);
  const [egpPerPoint, setEgpPerPoint] = useState(10);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [chronicLines, setChronicLines] = useState<ChronicLine[]>([emptyChronic()]);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [chronicOpen, setChronicOpen] = useState(false);
  const [customer, setCustomer] = useState<CustomerInfo | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [recent, setRecent] = useState<RecentCustomer[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [waUrl, setWaUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [redeeming, setRedeeming] = useState<number | null>(null);

  const items = useMemo(
    () =>
      lines
        .filter((l) => Number(l.price) > 0 && Number(l.qty) > 0)
        .map((l) => ({
          name: l.name,
          price: Number(l.price),
          qty: Number(l.qty),
          is_medicine: l.is_medicine,
        })),
    [lines],
  );

  const amountNum = Number(amount);
  const hasAmount = Number.isFinite(amountNum) && amountNum > 0;
  const itemsTotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const billAmount = items.length > 0 ? itemsTotal : hasAmount ? amountNum : 0;

  const eligiblePreview = useMemo(() => {
    if (items.length > 0) {
      return excludeMedicine
        ? items.filter((i) => !i.is_medicine).reduce((a, i) => a + i.price * i.qty, 0)
        : itemsTotal;
    }
    return hasAmount ? amountNum : 0;
  }, [items, itemsTotal, excludeMedicine, hasAmount, amountNum]);

  const pointsPreview =
    egpPerPoint > 0 ? Math.floor(eligiblePreview / egpPerPoint) : 0;

  const customerPoints = customer?.points ?? 0;
  const canSave = Boolean(phone.trim()) && billAmount > 0 && (customer || name.trim().length >= 2);

  // إعدادات + مكافآت + آخر عملاء
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [sRes, rRes, cRes] = await Promise.all([
          fetch('/api/staff/settings'),
          fetch('/api/staff/rewards'),
          fetch('/api/staff/customers?recent=5'),
        ]);
        if (cancelled) return;
        if (sRes.ok) {
          const s = await sRes.json();
          setEgpPerPoint(Number(s.egp_per_point ?? 10));
          setExcludeMedicine(Boolean(s.exclude_medicine ?? true));
        }
        if (rRes.ok) {
          const list = await rRes.json();
          setRewards((Array.isArray(list) ? list : []).filter((r: Reward) => r.active));
        }
        if (cRes.ok) {
          const list = await cRes.json();
          setRecent(Array.isArray(list) ? list : []);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // بحث بالرقم
  useEffect(() => {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8) {
      if (!customer || customer.phone.replace(/\D/g, '') !== digits) {
        setCustomer(null);
        setIsNew(false);
      }
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/staff/lookup?q=${encodeURIComponent(phone)}`, {
          signal: ctl.signal,
        });
        const data = await res.json();
        if (!res.ok || !Array.isArray(data) || data.length === 0) {
          setCustomer(null);
          setIsNew(true);
          return;
        }
        const match =
          data.find(
            (c: CustomerInfo) =>
              c.phone === digits || c.phone.endsWith(digits.slice(-9)),
          ) ?? data[0];
        setCustomer({
          name: match.name,
          phone: match.phone,
          points: Number(match.points ?? 0),
          card_token: match.card_token,
        });
        setIsNew(false);
        if (match.name) setName(match.name);
        if (match.phone) setPhone(match.phone);
      } catch (err: unknown) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (!isAbort) {
          setCustomer(null);
          setIsNew(true);
        }
      }
    }, 280);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- البحث يتبع رقم الموبايل فقط
  }, [phone]);

  function pickRecent(c: RecentCustomer) {
    setPhone(c.phone);
    setName(c.name || '');
    setCustomer({
      name: c.name,
      phone: c.phone,
      points: Number(c.points ?? 0),
      card_token: c.card_token,
    });
    setIsNew(false);
    setError('');
    setMsg('');
    setWaUrl('');
  }

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const setChronic = (i: number, patch: Partial<ChronicLine>) =>
    setChronicLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const chronicPayload = chronicLines
    .filter((l) => l.medicine_name.trim() && Number(l.duration_days) >= 1)
    .map((l) => ({
      medicine_name: l.medicine_name.trim(),
      duration_days: Math.floor(Number(l.duration_days)),
    }));

  async function refreshRecent() {
    try {
      const res = await fetch('/api/staff/customers?recent=5');
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setRecent(data);
    } catch {
      /* ignore */
    }
  }

  async function save() {
    setSaving(true);
    setError('');
    setMsg('');
    setWaUrl('');
    const payload: Record<string, unknown> = {
      phone,
      name,
      exclude_medicine: excludeMedicine,
    };
    if (items.length > 0) payload.items = items;
    else payload.amount = amountNum;
    if (chronicPayload.length > 0) payload.chronic = chronicPayload;

    const res = await fetch('/api/staff/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      error?: string;
      points_earned?: number;
      result?: { subtotal?: number };
      customer?: CustomerInfo;
      whatsapp_url?: string;
      refillsWarning?: string;
    };
    setSaving(false);
    if (!res.ok) {
      setError(data.error ?? 'تعذر حفظ الطلب');
      return;
    }
    const earned = data.points_earned ?? 0;
    const bal = data.customer?.points ?? 0;
    setMsg(
      `تم حفظ وإضافة النقاط. ${egp(data.result?.subtotal ?? billAmount)} — +${earned} نقطة (الرصيد ${bal})`,
    );
    if (data.refillsWarning) {
      setError(data.refillsWarning);
    }
    if (data.whatsapp_url) setWaUrl(data.whatsapp_url);
    setCustomer(
      data.customer
        ? {
            name: data.customer.name,
            phone: data.customer.phone,
            points: Number(data.customer.points ?? 0),
            card_token: data.customer.card_token,
          }
        : null,
    );
    setAmount('');
    setLines([emptyLine()]);
    setChronicLines([emptyChronic()]);
    setItemsOpen(false);
    setChronicOpen(false);
    await refreshRecent();
  }

  async function redeem(reward: Reward) {
    if (!customer?.phone && !phone) {
      setError('اختر العميل أولاً');
      return;
    }
    setRedeeming(reward.id);
    setError('');
    setMsg('');
    setWaUrl('');
    const res = await fetch('/api/staff/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: customer?.phone || phone, reward_id: reward.id }),
    });
    const data = await res.json();
    setRedeeming(null);
    if (!res.ok) {
      setError(data.error ?? 'تعذر صرف المكافأة');
      return;
    }
    const pts = Number(data.points ?? data.customer?.points ?? 0);
    setCustomer((c) => (c ? { ...c, points: pts } : c));
    setMsg(`تم صرف «${reward.name_ar}». الرصيد المتبقي ${pts} نقطة.`);
    if (data.whatsapp_url) setWaUrl(data.whatsapp_url);
  }

  return (
    <div className="pos">
      <h1>نقطة البيع</h1>

      {recent.length > 0 && (
        <section className="panel recent-strip" aria-label="آخر العملاء المسجلين">
          <div className="recent-label">آخر المسجّلين (QR)</div>
          <div className="recent-chips">
            {recent.map((c) => (
              <button
                key={c.phone}
                type="button"
                className={`recent-chip ${customer?.phone === c.phone ? 'on' : ''}`}
                onClick={() => pickRecent(c)}
              >
                <strong>{c.name || 'بدون اسم'}</strong>
                <span dir="ltr">{c.phone}</span>
                <em>{c.points ?? 0} نقطة</em>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="grid two">
        <div>
          <section className="panel">
            <h2>العميل</h2>
            <div className="row">
              <div>
                <label htmlFor="phone">رقم الموبايل</label>
                <input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                />
              </div>
              {(isNew || (!customer && phone.length >= 8)) && (
                <div>
                  <label htmlFor="cname">اسم العميل الجديد</label>
                  <input
                    id="cname"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              )}
            </div>

            {customer && (
              <>
                <p className="ok" style={{ marginBottom: '.6rem' }}>
                  {customer.name ?? 'عميل'} — رصيد <strong>{customerPoints}</strong> نقطة
                </p>
                <PointsProgressChart points={customerPoints} rewards={rewards} compact />
              </>
            )}
            {isNew && phone.length >= 8 && !customer && (
              <p className="muted">عميل جديد — هيتسجل مع حفظ النقاط.</p>
            )}
          </section>

          <section className="panel">
            <h2>المبلغ والنقاط</h2>
            <div className="row">
              <div>
                <label htmlFor="amount">
                  {excludeMedicine ? 'المبلغ المؤهل للنقاط (ج)' : 'إجمالي المبلغ (ج)'}
                </label>
                <input
                  id="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  disabled={items.length > 0}
                />
              </div>
              <div className="fit amount-mode">
                <span className="muted" style={{ display: 'block', marginBottom: '.35rem' }}>
                  احتساب النقاط
                </span>
                <div className="seg">
                  <button
                    type="button"
                    className={excludeMedicine ? 'on' : ''}
                    onClick={() => setExcludeMedicine(true)}
                  >
                    استبعاد أدوية
                  </button>
                  <button
                    type="button"
                    className={!excludeMedicine ? 'on' : ''}
                    onClick={() => setExcludeMedicine(false)}
                  >
                    شامل
                  </button>
                </div>
              </div>
            </div>
            {items.length > 0 && (
              <p className="muted">يتم الحساب من الأصناف المفتوحة بالأسفل.</p>
            )}
            <div className="earn-preview" aria-live="polite">
              <span>سيكتسب العميل</span>
              <strong>+{pointsPreview}</strong>
              <span>نقطة</span>
              {egpPerPoint > 0 && (
                <em className="muted">كل {egpPerPoint} ج = 1 نقطة</em>
              )}
            </div>
          </section>

          <details
            className="panel items-fold"
            open={itemsOpen}
            onToggle={(e) => setItemsOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary>أصناف اختيارية (تفصيلي)</summary>
            <p className="muted">مش مطلوبين للحفظ — لو حابة تحسبي النقاط من أصناف بدل المبلغ فقط.</p>
            {lines.map((l, i) => (
              <div className="item" key={i}>
                <input
                  type="text"
                  aria-label="اسم الصنف"
                  placeholder="اسم الصنف"
                  value={l.name}
                  onChange={(e) => setLine(i, { name: e.target.value })}
                />
                <input
                  type="number"
                  aria-label="السعر"
                  placeholder="السعر"
                  min="0"
                  step="0.01"
                  value={l.price}
                  onChange={(e) => setLine(i, { price: e.target.value })}
                />
                <input
                  type="number"
                  aria-label="الكمية"
                  placeholder="الكمية"
                  min="1"
                  step="1"
                  value={l.qty}
                  onChange={(e) => setLine(i, { qty: e.target.value })}
                />
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={l.is_medicine}
                    onChange={(e) => setLine(i, { is_medicine: e.target.checked })}
                  />
                  دواء
                </label>
                <button
                  type="button"
                  className="danger"
                  aria-label="حذف الصنف"
                  onClick={() =>
                    setLines((ls) =>
                      ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyLine()],
                    )
                  }
                >
                  حذف
                </button>
              </div>
            ))}
            <button
              type="button"
              className="ghost"
              onClick={() => setLines((ls) => [...ls, emptyLine()])}
            >
              إضافة صنف
            </button>
          </details>

          <details
            className="panel items-fold"
            open={chronicOpen}
            onToggle={(e) => setChronicOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary>متابعة علاج مزمن (اختياري)</summary>
            <p className="muted">
              سجّلي اسم الدواء ومدة الاستهلاك بالأيام — هنذكّر العميل قبل ما يخلص.
            </p>
            {chronicLines.map((l, i) => (
              <div className="chronic-item" key={i}>
                <input
                  type="text"
                  aria-label="اسم الدواء"
                  placeholder="اسم الدواء"
                  value={l.medicine_name}
                  onChange={(e) => setChronic(i, { medicine_name: e.target.value })}
                />
                <input
                  type="number"
                  aria-label="مدة الاستهلاك بالأيام"
                  placeholder="المدة (يوم)"
                  min="1"
                  step="1"
                  value={l.duration_days}
                  onChange={(e) => setChronic(i, { duration_days: e.target.value })}
                />
                <button
                  type="button"
                  className="danger"
                  aria-label="حذف دواء المتابعة"
                  onClick={() =>
                    setChronicLines((ls) =>
                      ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyChronic()],
                    )
                  }
                >
                  حذف
                </button>
              </div>
            ))}
            <button
              type="button"
              className="ghost"
              onClick={() => setChronicLines((ls) => [...ls, emptyChronic()])}
            >
              إضافة دواء للمتابعة
            </button>
          </details>
        </div>

        <aside>
          <section className="panel" style={{ marginTop: '0' }}>
            <h2>الإيصال السريع</h2>
            <div className="receipt" aria-live="polite">
              <div className="line">
                <span>المبلغ</span>
                <span>{billAmount > 0 ? egp(billAmount) : '—'}</span>
              </div>
              <div className="line muted">
                <span>مؤهل للنقاط</span>
                <span>{eligiblePreview > 0 ? egp(eligiblePreview) : '—'}</span>
              </div>
              <div className="rule" />
              <div className="line total">
                <span>نقاط مكتسبة</span>
                <span>+{pointsPreview}</span>
              </div>
            </div>

            {error && (
              <p className="err" role="alert">
                {error}
              </p>
            )}
            {msg && <p className="ok">{msg}</p>}
            {waUrl && (
              <p>
                <a className="wa-btn" href={waUrl} target="_blank" rel="noreferrer">
                  إرسال على واتساب
                </a>
              </p>
            )}

            <button
              type="button"
              className="save-points"
              onClick={save}
              disabled={!canSave || saving}
            >
              {saving ? 'جارٍ الحفظ…' : 'حفظ وإضافة النقاط'}
            </button>
          </section>

          <section className="panel">
            <h2>صرف المكافأة</h2>
            {!customer ? (
              <p className="muted">اختر عميلاً لعرض المكافآت.</p>
            ) : rewards.length === 0 ? (
              <p className="muted">لا توجد مكافآت مفعّلة.</p>
            ) : (
              <ul className="pos-rewards">
                {rewards.map((rw) => {
                  const can = customerPoints >= rw.points_cost;
                  return (
                    <li key={rw.id}>
                      <div>
                        <strong>{rw.name_ar}</strong>
                        <div className="muted">
                          {rewardDesc(rw)} · {rw.points_cost} نقطة
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!can || redeeming === rw.id}
                        onClick={() => redeem(rw)}
                      >
                        {redeeming === rw.id ? 'جارٍ…' : 'صرف المكافأة'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
