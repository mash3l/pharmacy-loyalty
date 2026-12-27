'use client';

import { useEffect, useState } from 'react';

type RewardKind = 'delivery' | 'percent' | 'fixed';

type Reward = {
  id: number | string;
  name_ar: string;
  points_cost: number;
  kind: RewardKind | string;
  value: number;
  active: boolean;
};

type LoyaltySettings = {
  egp_per_point: number;
  exclude_medicine: boolean;
};

const KIND_LABEL: Record<string, string> = {
  delivery: 'توصيل مجاني',
  percent: 'خصم نسبة %',
  fixed: 'خصم مبلغ ثابت (ج)',
};

function describeReward(r: Reward): string {
  if (r.kind === 'delivery') return 'توصيل مجاني على الطلب';
  if (r.kind === 'percent') return `خصم ${Number(r.value ?? 0)}%`;
  return `خصم ${Number(r.value ?? 0)} ج`;
}

export default function RulesManager() {
  const [settings, setSettings] = useState<LoyaltySettings>({
    egp_per_point: 10,
    exclude_medicine: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // نموذج إضافة مكافأة جديدة
  const [nameAr, setNameAr] = useState('');
  const [pointsCost, setPointsCost] = useState('50');
  const [kind, setKind] = useState<RewardKind>('delivery');
  const [value, setValue] = useState('0');
  const [active, setActive] = useState(true);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [sRes, rRes] = await Promise.all([
        fetch('/api/staff/settings'),
        fetch('/api/staff/rewards'),
      ]);

      if (sRes.ok) {
        const sData = await sRes.json();
        setSettings({
          egp_per_point: Number(sData.egp_per_point ?? 10),
          exclude_medicine: Boolean(sData.exclude_medicine ?? true),
        });
      }

      const rData = await rRes.json();
      if (!rRes.ok) {
        setError(rData.error ?? 'تعذر تحميل المكافآت');
      } else {
        setRewards(Array.isArray(rData) ? rData : rData.rewards ?? []);
      }
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg('');
    setError('');
    try {
      const res = await fetch('/api/staff/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          egp_per_point: Number(settings.egp_per_point),
          exclude_medicine: settings.exclude_medicine,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'تعذر حفظ إعدادات النقاط');
      } else {
        setSettingsMsg('تم حفظ إعدادات النقاط.');
      }
    } catch {
      setError('تعذر حفظ إعدادات النقاط');
    } finally {
      setSavingSettings(false);
    }
  }

  async function createReward(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const payload = {
      name_ar: nameAr.trim(),
      points_cost: Number(pointsCost),
      kind,
      value: kind === 'delivery' ? 0 : Number(value),
      active,
    };
    const res = await fetch('/api/staff/rewards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? 'تعذر إضافة المكافأة');
      return;
    }
    setNameAr('');
    setPointsCost('50');
    setKind('delivery');
    setValue('0');
    setActive(true);
    await loadAll();
  }

  async function toggleReward(id: Reward['id'], nextActive: boolean) {
    setError('');
    const res = await fetch(`/api/staff/rewards/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: nextActive }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? 'تعذر تعديل المكافأة');
      return;
    }
    await loadAll();
  }

  async function deleteReward(id: Reward['id']) {
    if (!confirm('حذف المكافأة نهائياً؟')) return;
    setError('');
    const res = await fetch(`/api/staff/rewards/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? 'تعذر حذف المكافأة');
      return;
    }
    await loadAll();
  }

  return (
    <>
      <h1>إعدادات النقاط والمكافآت</h1>
      <p className="muted">
        تحكم في معدل احتساب النقاط والمكافآت المتاحة للعملاء (توصيل مجاني أو خصم) من هنا مباشرة.
      </p>

      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {settingsMsg && <p className="muted">{settingsMsg}</p>}

      {/* 1. إعدادات النقاط */}
      <form className="panel" onSubmit={saveSettings}>
        <h2>قاعدة النقاط</h2>
        <div className="row">
          <div>
            <label htmlFor="egp-per-point">كل كام جنيه = 1 نقطة</label>
            <input
              id="egp-per-point"
              type="number"
              min="1"
              step="1"
              value={settings.egp_per_point}
              onChange={(e) =>
                setSettings((s) => ({ ...s, egp_per_point: Number(e.target.value) }))
              }
              required
            />
          </div>
          <label className="chk fit" style={{ alignSelf: 'end' }}>
            <input
              type="checkbox"
              checked={settings.exclude_medicine}
              onChange={(e) =>
                setSettings((s) => ({ ...s, exclude_medicine: e.target.checked }))
              }
            />
            استبعاد الأدوية من النقاط
          </label>
          <div className="fit" style={{ alignSelf: 'end' }}>
            <button type="submit" disabled={savingSettings}>
              {savingSettings ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
            </button>
          </div>
        </div>
      </form>

      {/* 2. جدول المكافآت */}
      <div className="panel" style={{ overflowX: 'auto', marginTop: '1rem' }}>
        <h2>المكافآت</h2>
        {loading ? (
          <p className="muted">جارٍ التحميل…</p>
        ) : rewards.length === 0 ? (
          <p className="muted">لا توجد مكافآت بعد. أضف أول مكافأة من النموذج بالأسفل.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>المكافأة</th>
                <th>النوع / القيمة</th>
                <th>النقاط المطلوبة</th>
                <th>الحالة</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rewards.map((r) => (
                <tr key={String(r.id)}>
                  <td>
                    <strong>{r.name_ar}</strong>
                  </td>
                  <td className="muted">
                    {KIND_LABEL[r.kind] ?? r.kind} — {describeReward(r)}
                  </td>
                  <td>{r.points_cost} نقطة</td>
                  <td>
                    <label className="chk">
                      <input
                        type="checkbox"
                        checked={Boolean(r.active)}
                        onChange={(e) => toggleReward(r.id, e.target.checked)}
                      />
                      {r.active ? 'مفعّلة' : 'متوقفة'}
                    </label>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => deleteReward(r.id)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 3. إضافة مكافأة جديدة */}
      <form className="panel" onSubmit={createReward} style={{ marginTop: '1rem' }}>
        <h2>مكافأة جديدة</h2>
        <div className="row">
          <div>
            <label htmlFor="rw-name">اسم المكافأة</label>
            <input
              id="rw-name"
              type="text"
              placeholder="مثال: توصيل مجاني"
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="rw-kind">النوع</label>
            <select
              id="rw-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as RewardKind)}
            >
              <option value="delivery">توصيل مجاني</option>
              <option value="percent">خصم نسبة %</option>
              <option value="fixed">خصم مبلغ ثابت (ج)</option>
            </select>
          </div>
          <div>
            <label htmlFor="rw-cost">النقاط المطلوبة</label>
            <input
              id="rw-cost"
              type="number"
              min="1"
              value={pointsCost}
              onChange={(e) => setPointsCost(e.target.value)}
              required
            />
          </div>
          {kind !== 'delivery' && (
            <div>
              <label htmlFor="rw-val">
                {kind === 'percent' ? 'النسبة %' : 'قيمة الخصم (ج)'}
              </label>
              <input
                id="rw-val"
                type="number"
                min="0"
                step="any"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              />
            </div>
          )}
        </div>
        <div className="row" style={{ marginTop: '.8rem' }}>
          <label className="chk fit">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            مفعّلة فوراً
          </label>
          <div className="fit">
            <button type="submit">حفظ المكافأة</button>
          </div>
        </div>
      </form>
    </>
  );
}