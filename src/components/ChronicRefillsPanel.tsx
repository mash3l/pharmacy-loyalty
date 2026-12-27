'use client';

import { useState } from 'react';
import {
  buildRefillReminderMessage,
  formatRefillDate,
  type ChronicRefillRow,
} from '@/lib/chronicRefills';
import { buildWhatsAppUrl } from '@/lib/customerCampaigns';

type Props = {
  refills?: ChronicRefillRow[];
};

export default function ChronicRefillsPanel({ refills: initial = [] }: Props) {
  // State
  const [rows, setRows] = useState(initial);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Functions
  async function markReminded(id: number) {
    setError('');
    setStatusMsg('');
    setBusyId(id);
    try {
      const res = await fetch(`/api/staff/refills/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reminded: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'تعذر تحديث حالة التذكير');
        return;
      }
      setRows((prev) => prev.filter((r) => r.id !== id));
      setStatusMsg('تم تعليم السجل كمُذكَّر.');
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setBusyId(null);
    }
  }

  if (initial.length === 0 && rows.length === 0) {
    return (
      <section className="panel">
        <h2>متابعة الأمراض المزمنة (قرب يخلص)</h2>
        <p className="muted">لا توجد أدوية تحتاج تذكيراً خلال الأيام الثلاثة القادمة.</p>
      </section>
    );
  }

  return (
    <section className="panel chronic-panel">
      <h2>متابعة الأمراض المزمنة (قرب يخلص)</h2>
      <p className="muted">سجلات التجديد المستحقة أو المتأخرة ولم يُرسل لها تذكير بعد.</p>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {statusMsg && <p className="ok">{statusMsg}</p>}
      {rows.length === 0 ? (
        <p className="muted">تم التعامل مع كل التذكيرات الحالية.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>العميل</th>
              <th>الدواء</th>
              <th>تاريخ الانتهاء</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const message = buildRefillReminderMessage(
                r.customer_name,
                r.medicine_name,
                r.next_refill_date,
              );
              const waUrl = buildWhatsAppUrl(r.customer_phone, message);
              return (
                <tr key={r.id}>
                  <td>{r.customer_name || '—'}</td>
                  <td>{r.medicine_name}</td>
                  <td>{formatRefillDate(r.next_refill_date)}</td>
                  <td>
                    <div className="row-actions">
                      <a
                        className="wa-btn compact"
                        href={waUrl || undefined}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`إرسال تذكير واتساب لـ ${r.customer_name || r.customer_phone}`}
                      >
                        إرسال تذكير واتساب
                      </a>
                      <button
                        type="button"
                        className="ghost"
                        disabled={busyId === r.id}
                        onClick={() => markReminded(r.id)}
                      >
                        {busyId === r.id ? 'جارٍ…' : 'تم التذكير / التجديد'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
