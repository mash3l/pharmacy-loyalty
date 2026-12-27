'use client';

import { useRef, useState } from 'react';
import ChronicRefillsPanel from '@/components/ChronicRefillsPanel';
import type { ChronicRefillRow } from '@/lib/chronicRefills';
import {
  buildCustomersCsv,
  buildWhatsAppUrl,
  computeHubStats,
  downloadCsvFile,
  filterCustomersBySegment,
  randomBulkSendDelayMs,
  renderTemplateMessage,
  segmentLabel,
  sleep,
  TEMPLATE_LINK_VAR,
  TEMPLATE_NAME_VAR,
  TEMPLATE_POINTS_VAR,
  type CampaignCustomer,
  type CampaignReward,
  type CampaignSegment,
  type MessageTemplate,
} from '@/lib/customerCampaigns';

type Props = {
  customers: CampaignCustomer[];
  rewards: CampaignReward[];
  templates: MessageTemplate[];
  refills: ChronicRefillRow[];
};

const SEGMENTS: CampaignSegment[] = ['all', 'ready', 'almost', 'sleeping', 'vip'];
const DEFAULT_BODY =
  'مرحباً {الاسم}\nرصيدك الحالي {النقاط} نقطة.\nشاهدي مكافآتك من هنا:\n{الرابط}';
const EMPTY_TEMPLATE_ID = 0;

type ApiError = { error?: string };

export default function CustomersHub({
  customers,
  rewards,
  templates: initialTemplates,
  refills,
}: Props) {
  // State
  const [segment, setSegment] = useState<CampaignSegment>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [templates, setTemplates] = useState<MessageTemplate[]>(initialTemplates);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number>(
    initialTemplates[0]?.id ?? EMPTY_TEMPLATE_ID,
  );
  const [draftTitle, setDraftTitle] = useState(initialTemplates[0]?.title ?? 'رسالة عامة');
  const [draftBody, setDraftBody] = useState(initialTemplates[0]?.body ?? DEFAULT_BODY);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [sentPhones, setSentPhones] = useState<Record<string, true>>({});
  const [isBulkSending, setIsBulkSending] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const shouldStopBulkRef = useRef(false);

  // Variables
  const filteredCustomers = filterCustomersBySegment(
    customers,
    segment,
    rewards,
    searchQuery,
  );
  const stats = computeHubStats(customers, rewards);
  const previewCustomer = filteredCustomers[0] ?? null;
  const previewMessage = previewCustomer
    ? renderTemplateMessage(draftBody, previewCustomer)
    : draftBody;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;
  const isEditingExisting = selectedTemplate !== null;

  // Functions
  function clearFeedback() {
    setError('');
    setStatusMsg('');
  }

  function insertVariable(token: string) {
    const el = bodyRef.current;
    if (!el) {
      setDraftBody((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? draftBody.length;
    const end = el.selectionEnd ?? draftBody.length;
    const next = `${draftBody.slice(0, start)}${token}${draftBody.slice(end)}`;
    setDraftBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + token.length;
      el.setSelectionRange(caret, caret);
    });
  }

  function selectTemplate(id: number) {
    clearFeedback();
    setSelectedTemplateId(id);
    const found = templates.find((t) => t.id === id);
    if (!found) return;
    setDraftTitle(found.title);
    setDraftBody(found.body);
    if (SEGMENTS.includes(found.segment as CampaignSegment)) {
      setSegment(found.segment as CampaignSegment);
    }
  }

  function startNewTemplate() {
    clearFeedback();
    setSelectedTemplateId(EMPTY_TEMPLATE_ID);
    setDraftTitle('قالب جديد');
    setDraftBody(DEFAULT_BODY);
  }

  async function saveTemplate() {
    clearFeedback();
    setIsSavingTemplate(true);
    try {
      const payload = { title: draftTitle, segment, body: draftBody };
      const isCreate = selectedTemplateId === EMPTY_TEMPLATE_ID;
      const res = await fetch(
        isCreate ? '/api/staff/templates' : `/api/staff/templates/${selectedTemplateId}`,
        {
          method: isCreate ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as MessageTemplate & ApiError;
      if (!res.ok) {
        setError(data.error ?? 'تعذر حفظ القالب');
        return;
      }
      setTemplates((prev) => {
        if (isCreate) return [...prev, data];
        return prev.map((t) => (t.id === data.id ? data : t));
      });
      setSelectedTemplateId(data.id);
      setStatusMsg(isCreate ? 'تم إنشاء القالب.' : 'تم حفظ التعديل.');
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setIsSavingTemplate(false);
    }
  }

  async function deleteTemplate() {
    if (selectedTemplateId === EMPTY_TEMPLATE_ID) return;
    if (!confirm('حذف القالب نهائياً؟')) return;
    clearFeedback();
    try {
      const res = await fetch(`/api/staff/templates/${selectedTemplateId}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as ApiError;
      if (!res.ok) {
        setError(data.error ?? 'تعذر حذف القالب');
        return;
      }
      const nextList = templates.filter((t) => t.id !== selectedTemplateId);
      setTemplates(nextList);
      if (nextList[0]) selectTemplate(nextList[0].id);
      else startNewTemplate();
      setStatusMsg('تم حذف القالب.');
    } catch {
      setError('تعذر حذف القالب');
    }
  }

  function exportCsv() {
    clearFeedback();
    if (filteredCustomers.length === 0) {
      setError('لا يوجد عملاء في الفلتر الحالي للتصدير');
      return;
    }
    const csv = buildCustomersCsv(filteredCustomers, draftBody);
    downloadCsvFile(`customers-${segment}.csv`, csv);
    setStatusMsg(`تم تصدير ${filteredCustomers.length} عميلاً.`);
  }

  function markSent(phone: string) {
    setSentPhones((prev) => ({ ...prev, [phone]: true }));
  }

  function stopBulkSend() {
    shouldStopBulkRef.current = true;
    setBulkProgress('جارٍ الإيقاف…');
  }

  async function sendBulkQueue() {
    clearFeedback();
    if (filteredCustomers.length === 0) {
      setError('لا يوجد عملاء في الفلتر الحالي للإرسال');
      return;
    }

    shouldStopBulkRef.current = false;
    setIsBulkSending(true);
    const total = filteredCustomers.length;
    let sentCount = 0;

    for (let i = 0; i < filteredCustomers.length; i += 1) {
      if (shouldStopBulkRef.current) {
        setStatusMsg(`تم الإيقاف بعد إرسال ${sentCount} من ${total}.`);
        break;
      }

      const customer = filteredCustomers[i];
      const message = renderTemplateMessage(draftBody, customer);
      setBulkProgress(`جارٍ الإرسال ${i + 1} من ${total}…`);

      try {
        const res = await fetch('/api/staff/campaigns/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipients: [{ phone: customer.phone, message }],
          }),
        });
        const data = (await res.json()) as ApiError;
        if (!res.ok) {
          setError(data.error ?? 'تعذر الإرسال الجماعي');
          break;
        }
        markSent(customer.phone);
        sentCount += 1;
      } catch {
        setError('تعذر الاتصال بالخادم أثناء الإرسال الجماعي');
        break;
      }

      const hasMore = i < filteredCustomers.length - 1;
      if (hasMore && !shouldStopBulkRef.current) {
        await sleep(randomBulkSendDelayMs());
      }
    }

    setIsBulkSending(false);
    setBulkProgress('');
    if (!shouldStopBulkRef.current && sentCount === total) {
      setStatusMsg(`اكتمل الإرسال الجماعي: ${sentCount} رسالة.`);
    }
  }

  // Effects — لا يوجد: القيم مشتقة أثناء الـ render

  return (
    <div className="customers-hub">
      <header className="hub-header">
        <div>
          <h1>لوحة العملاء والحملات</h1>
          <p className="muted">فلاتر ذكية، قوالب واتساب، وتصدير جاهز للحملة.</p>
        </div>
        <div className="hub-header-actions">
          <button type="button" className="ghost" onClick={exportCsv} disabled={isBulkSending}>
            تصدير CSV
          </button>
          {!isBulkSending ? (
            <button type="button" onClick={sendBulkQueue}>
              إرسال جماعي (طابور آمن)
            </button>
          ) : (
            <button type="button" className="danger" onClick={stopBulkSend}>
              إيقاف
            </button>
          )}
        </div>
      </header>

      {bulkProgress && (
        <p className="ok bulk-progress" aria-live="polite">
          {bulkProgress}
        </p>
      )}

      <section className="hub-stats" aria-label="إحصائيات سريعة">
        <article className="hub-stat">
          <span className="muted">إجمالي العملاء</span>
          <strong>{stats.totalCustomers}</strong>
        </article>
        <article className="hub-stat">
          <span className="muted">جاهزين للصرف</span>
          <strong>{stats.readyCount}</strong>
        </article>
        <article className="hub-stat">
          <span className="muted">النقاط النشطة</span>
          <strong>{stats.totalActivePoints}</strong>
        </article>
      </section>

      <ChronicRefillsPanel refills={refills} />

      <section className="panel">
        <div className="hub-toolbar">
          <div className="segment-row" role="group" aria-label="شرائح العملاء">
            {SEGMENTS.map((key) => (
              <button
                key={key}
                type="button"
                className={`segment-chip ${segment === key ? 'on' : ''}`}
                onClick={() => setSegment(key)}
              >
                {segmentLabel(key)}
              </button>
            ))}
          </div>
          <div className="hub-search">
            <label htmlFor="customer-search">بحث بالاسم أو الرقم</label>
            <input
              id="customer-search"
              type="text"
              placeholder="اسم أو رقم موبايل"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
        <p className="muted">المعروض الآن: {filteredCustomers.length} عميل</p>
      </section>

      <section className="panel campaign-panel">
        <h2>منشئ حملات واتساب</h2>
        <div className="row">
          <div>
            <label htmlFor="tpl-select">القالب</label>
            <select
              id="tpl-select"
              value={selectedTemplateId}
              onChange={(e) => {
                const id = Number(e.target.value);
                if (id === EMPTY_TEMPLATE_ID) startNewTemplate();
                else selectTemplate(id);
              }}
            >
              <option value={EMPTY_TEMPLATE_ID}>— قالب جديد —</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tpl-title">عنوان القالب</label>
            <input
              id="tpl-title"
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
            />
          </div>
        </div>

        <div className="var-row">
          <span className="muted">إدراج متغير:</span>
          <button type="button" className="ghost" onClick={() => insertVariable(TEMPLATE_NAME_VAR)}>
            {TEMPLATE_NAME_VAR}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => insertVariable(TEMPLATE_POINTS_VAR)}
          >
            {TEMPLATE_POINTS_VAR}
          </button>
          <button type="button" className="ghost" onClick={() => insertVariable(TEMPLATE_LINK_VAR)}>
            {TEMPLATE_LINK_VAR}
          </button>
        </div>

        <label htmlFor="tpl-body">نص الرسالة</label>
        <textarea
          id="tpl-body"
          ref={bodyRef}
          className="campaign-body"
          rows={5}
          value={draftBody}
          onChange={(e) => setDraftBody(e.target.value)}
        />

        <div className="campaign-actions">
          <button type="button" className="ghost" onClick={startNewTemplate}>
            قالب جديد
          </button>
          <button type="button" onClick={saveTemplate} disabled={isSavingTemplate}>
            {isSavingTemplate ? 'جارٍ الحفظ…' : isEditingExisting ? 'حفظ التعديل' : 'حفظ القالب'}
          </button>
          <button
            type="button"
            className="danger"
            onClick={deleteTemplate}
            disabled={!isEditingExisting}
          >
            حذف القالب
          </button>
        </div>

        <div className="campaign-preview">
          <h3>معاينة فورية</h3>
          {previewCustomer ? (
            <p className="muted">لأول عميل في القائمة: {previewCustomer.name || 'بدون اسم'}</p>
          ) : (
            <p className="muted">لا يوجد عملاء في الفلتر الحالي للمعاينة.</p>
          )}
          <pre className="preview-box">{previewMessage}</pre>
        </div>
      </section>

      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {statusMsg && <p className="ok">{statusMsg}</p>}

      <section className="panel" style={{ overflowX: 'auto' }}>
        <h2>قائمة العملاء</h2>
        {filteredCustomers.length === 0 ? (
          <p className="muted">لا يوجد عملاء مطابقون للفلتر أو البحث.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الموبايل</th>
                <th>النقاط</th>
                <th>إجمالي المشتريات</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.map((c) => {
                const message = renderTemplateMessage(draftBody, c);
                const waUrl = buildWhatsAppUrl(c.phone, message);
                const isSent = Boolean(sentPhones[c.phone]);
                return (
                  <tr key={c.phone}>
                    <td>{c.name ?? '—'}</td>
                    <td dir="ltr" style={{ textAlign: 'right' }}>
                      {c.phone}
                    </td>
                    <td>{Number(c.points ?? 0)}</td>
                    <td>{Number(c.lifetime_egp ?? 0).toFixed(2)} ج</td>
                    <td>
                      <div className="row-actions">
                        {c.card_token ? (
                          <a
                            className="ghost action-link"
                            href={`/card/${encodeURIComponent(c.card_token)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            فتح الكارت
                          </a>
                        ) : (
                          <span className="muted">بدون كارت</span>
                        )}
                        {isSent ? (
                          <span className="ok sent-flag">✓ تم الإرسال</span>
                        ) : (
                          <a
                            className="wa-btn compact"
                            href={waUrl || undefined}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`إرسال واتساب إلى ${c.name || c.phone}`}
                            onClick={() => {
                              if (waUrl) markSent(c.phone);
                            }}
                          >
                            إرسال واتساب
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
