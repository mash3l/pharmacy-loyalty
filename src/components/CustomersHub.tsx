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
  publicBaseUrl: string;
};

const SEGMENTS: CampaignSegment[] = ['all', 'ready', 'almost', 'sleeping', 'vip'];
const DEFAULT_BODY =
  'مرحباً {الاسم}\nرصيدك الحالي {النقاط} نقطة.\nشاهدي مكافآتك من هنا:\n{الرابط}';
const EMPTY_TEMPLATE_ID = 0;

type ApiError = { error?: string };
type SelectedMap = Record<string, true>;
type CustomerDraft = { name: string; phone: string; pos_code: string };
type UndoAdjustment = { phone: string; expectedPoints: number; actualDelta: number };

function isOptedOut(customer: CampaignCustomer): boolean {
  return customer.whatsapp_opt_out === true;
}

function defaultSelected(list: CampaignCustomer[]): SelectedMap {
  const next: SelectedMap = {};
  for (const customer of list) {
    if (!isOptedOut(customer)) next[customer.phone] = true;
  }
  return next;
}

export default function CustomersHub({
  customers: initialCustomers,
  rewards,
  templates: initialTemplates,
  refills,
  publicBaseUrl,
}: Props) {
  // State
  const [customers, setCustomers] = useState(initialCustomers);
  const [segment, setSegment] = useState<CampaignSegment>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhones, setSelectedPhones] = useState<SelectedMap>(() =>
    defaultSelected(filterCustomersBySegment(initialCustomers, 'all', rewards, '')),
  );
  const [templates, setTemplates] = useState<MessageTemplate[]>(initialTemplates);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number>(
    initialTemplates[0]?.id ?? EMPTY_TEMPLATE_ID,
  );
  const [draftTitle, setDraftTitle] = useState(initialTemplates[0]?.title ?? 'رسالة عامة');
  const [draftBody, setDraftBody] = useState(initialTemplates[0]?.body ?? DEFAULT_BODY);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [optOutBusyPhone, setOptOutBusyPhone] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [sentPhones, setSentPhones] = useState<Record<string, true>>({});
  const [isBulkSending, setIsBulkSending] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');
  const [customerDialog, setCustomerDialog] = useState<'create' | CampaignCustomer | null>(null);
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft>({
    name: '',
    phone: '',
    pos_code: '',
  });
  const [customerBusy, setCustomerBusy] = useState(false);
  const [adjustingCustomer, setAdjustingCustomer] = useState<CampaignCustomer | null>(null);
  const [adjustmentDelta, setAdjustmentDelta] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustmentBusy, setAdjustmentBusy] = useState(false);
  const [undoAdjustment, setUndoAdjustment] = useState<UndoAdjustment | null>(null);
  const [undoAdjustmentBusy, setUndoAdjustmentBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const shouldStopBulkRef = useRef(false);

  // Variables
  const filteredCustomers = filterCustomersBySegment(
    customers,
    segment,
    rewards,
    searchQuery,
  );
  const selectedRecipients = filteredCustomers.filter((c) => selectedPhones[c.phone]);
  const selectedCount = selectedRecipients.length;
  const selectableInFilter = filteredCustomers.filter((c) => !isOptedOut(c));
  const allSelectableChecked =
    selectableInFilter.length > 0 &&
    selectableInFilter.every((c) => Boolean(selectedPhones[c.phone]));
  const stats = computeHubStats(customers, rewards);
  const previewCustomer = selectedRecipients[0] ?? filteredCustomers[0] ?? null;
  const previewMessage = previewCustomer
    ? renderTemplateMessage(draftBody, previewCustomer, publicBaseUrl)
    : draftBody;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;
  const isEditingExisting = selectedTemplate !== null;

  // Functions
  function clearFeedback() {
    setError('');
    setStatusMsg('');
  }

  function applyFilter(nextSegment: CampaignSegment, nextSearch: string) {
    setSelectedPhones(
      defaultSelected(filterCustomersBySegment(customers, nextSegment, rewards, nextSearch)),
    );
  }

  function changeSegment(key: CampaignSegment) {
    setSegment(key);
    applyFilter(key, searchQuery);
  }

  function changeSearch(value: string) {
    setSearchQuery(value);
    applyFilter(segment, value);
  }

  function togglePhone(phone: string, checked: boolean) {
    setSelectedPhones((prev) => {
      const next = { ...prev };
      if (checked) next[phone] = true;
      else delete next[phone];
      return next;
    });
  }

  function toggleSelectAll(checked: boolean) {
    setSelectedPhones((prev) => {
      const next = { ...prev };
      for (const customer of filteredCustomers) {
        if (checked) {
          if (!isOptedOut(customer)) next[customer.phone] = true;
        } else {
          delete next[customer.phone];
        }
      }
      return next;
    });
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
      changeSegment(found.segment as CampaignSegment);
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
    const csv = buildCustomersCsv(filteredCustomers, draftBody, publicBaseUrl);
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

  function openCustomerDialog(customer?: CampaignCustomer) {
    clearFeedback();
    setCustomerDraft({
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      pos_code: customer?.pos_code ?? '',
    });
    setCustomerDialog(customer ?? 'create');
  }

  async function saveCustomer() {
    clearFeedback();
    setCustomerBusy(true);
    const isCreate = customerDialog === 'create';
    const phone = isCreate
      ? customerDraft.phone
      : (customerDialog as CampaignCustomer).phone;
    try {
      const res = await fetch(
        isCreate
          ? '/api/staff/customers'
          : `/api/staff/customers/${encodeURIComponent(phone)}`,
        {
          method: isCreate ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: customerDraft.name,
            ...(isCreate ? { phone: customerDraft.phone } : {}),
            pos_code: customerDraft.pos_code,
          }),
        },
      );
      const data = (await res.json()) as CampaignCustomer & ApiError;
      if (!res.ok) {
        setError(data.error ?? 'تعذر حفظ بيانات العميل');
        return;
      }
      setCustomers((prev) =>
        isCreate
          ? [data, ...prev.filter((row) => row.phone !== data.phone)]
          : prev.map((row) => (row.phone === data.phone ? { ...row, ...data } : row)),
      );
      setCustomerDialog(null);
      setStatusMsg(isCreate ? 'تمت إضافة العميل.' : 'تم تحديث بيانات العميل.');
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setCustomerBusy(false);
    }
  }

  async function submitAdjustment() {
    if (!adjustingCustomer) return;
    clearFeedback();
    const delta = Number(adjustmentDelta);
    if (!Number.isSafeInteger(delta) || delta === 0) {
      setError('أدخل عدداً صحيحاً موجباً للإضافة أو سالباً للخصم.');
      return;
    }
    setAdjustmentBusy(true);
    try {
      const res = await fetch('/api/admin/points/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: adjustingCustomer.phone,
          delta,
          reason: adjustmentReason,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        points?: number;
        actual_delta?: number;
      };
      if (!res.ok) {
        setError(data.error ?? 'تعذر تصحيح الرصيد');
        return;
      }
      const points = Number(data.points ?? 0);
      const actualDelta = Number(data.actual_delta ?? 0);
      setCustomers((prev) =>
        prev.map((row) =>
          row.phone === adjustingCustomer.phone ? { ...row, points } : row,
        ),
      );
      setUndoAdjustment(
        actualDelta === 0
          ? null
          : { phone: adjustingCustomer.phone, expectedPoints: points, actualDelta },
      );
      setAdjustingCustomer(null);
      setAdjustmentDelta('');
      setAdjustmentReason('');
      setStatusMsg(`تم تصحيح الرصيد. الرصيد الحالي ${points} نقطة.`);
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setAdjustmentBusy(false);
    }
  }

  async function undoAdjustmentNow() {
    if (!undoAdjustment) return;
    clearFeedback();
    setUndoAdjustmentBusy(true);
    try {
      const res = await fetch('/api/admin/points/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: undoAdjustment.phone,
          delta: -undoAdjustment.actualDelta,
          expected_points: undoAdjustment.expectedPoints,
          reason: 'التراجع عن آخر تصحيح للرصيد',
        }),
      });
      const data = (await res.json()) as { error?: string; points?: number };
      if (!res.ok) {
        setError(data.error ?? 'تعذر التراجع عن العملية');
        return;
      }
      const points = Number(data.points ?? 0);
      setCustomers((prev) =>
        prev.map((row) => (row.phone === undoAdjustment.phone ? { ...row, points } : row)),
      );
      setUndoAdjustment(null);
      setStatusMsg(`تم التراجع عن العملية. الرصيد الحالي ${points} نقطة.`);
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setUndoAdjustmentBusy(false);
    }
  }

  async function toggleOptOut(customer: CampaignCustomer) {
    clearFeedback();
    const nextValue = !isOptedOut(customer);
    setOptOutBusyPhone(customer.phone);
    try {
      const res = await fetch(
        `/api/staff/customers/${encodeURIComponent(customer.phone)}/opt-out`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ whatsapp_opt_out: nextValue }),
        },
      );
      const data = (await res.json()) as CampaignCustomer & ApiError;
      if (!res.ok) {
        setError(data.error ?? 'تعذر تحديث حالة الاستثناء');
        return;
      }
      setCustomers((prev) =>
        prev.map((row) =>
          row.phone === customer.phone
            ? { ...row, whatsapp_opt_out: data.whatsapp_opt_out === true }
            : row,
        ),
      );
      if (nextValue) {
        setSelectedPhones((prev) => {
          const next = { ...prev };
          delete next[customer.phone];
          return next;
        });
        setStatusMsg(`تم إيقاف الإرسال التلقائي لـ ${customer.name || customer.phone}.`);
      } else {
        setStatusMsg(`تم تفعيل الإرسال التلقائي لـ ${customer.name || customer.phone}.`);
      }
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setOptOutBusyPhone(null);
    }
  }

  async function sendBulkQueue() {
    clearFeedback();
    if (selectedRecipients.length === 0) {
      setError('حدّدي عملاء من القائمة أولاً قبل الإرسال الجماعي');
      return;
    }

    shouldStopBulkRef.current = false;
    setIsBulkSending(true);
    const queue = selectedRecipients;
    const total = queue.length;
    let sentCount = 0;

    for (let i = 0; i < queue.length; i += 1) {
      if (shouldStopBulkRef.current) {
        setStatusMsg(`تم الإيقاف بعد إرسال ${sentCount} من ${total}.`);
        break;
      }

      const customer = queue[i];
      const message = renderTemplateMessage(draftBody, customer, publicBaseUrl);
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

      const hasMore = i < queue.length - 1;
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
          <button type="button" onClick={() => openCustomerDialog()} disabled={isBulkSending}>
            إضافة عميل
          </button>
          <button type="button" className="ghost" onClick={exportCsv} disabled={isBulkSending}>
            تصدير CSV
          </button>
          {!isBulkSending ? (
            <button
              type="button"
              className="ghost"
              onClick={sendBulkQueue}
              disabled={selectedCount === 0}
            >
              إرسال جماعي ({selectedCount})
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
                onClick={() => changeSegment(key)}
              >
                {segmentLabel(key)}
              </button>
            ))}
          </div>
          <div className="hub-search">
            <label htmlFor="customer-search">بحث بالاسم أو رقم الموبايل أو كود الكاشير</label>
            <input
              id="customer-search"
              type="text"
              placeholder="اسم أو رقم موبايل أو POS code"
              value={searchQuery}
              onChange={(e) => changeSearch(e.target.value)}
            />
          </div>
        </div>
        <p className="muted">
          المعروض الآن: {filteredCustomers.length} عميل — المحدّدون للإرسال: {selectedCount}
        </p>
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
      {statusMsg && (
        <div className="customer-feedback">
          <p className="ok">{statusMsg}</p>
          {undoAdjustment && (
            <button
              type="button"
              className="ghost"
              disabled={undoAdjustmentBusy}
              onClick={undoAdjustmentNow}
            >
              {undoAdjustmentBusy ? 'جارٍ التراجع…' : 'تراجع عن آخر عملية (Undo)'}
            </button>
          )}
        </div>
      )}

      <section className="panel" style={{ overflowX: 'auto' }}>
        <h2>قائمة العملاء</h2>
        {filteredCustomers.length === 0 ? (
          <p className="muted">لا يوجد عملاء مطابقون للفلتر أو البحث.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th className="col-check">
                  <input
                    type="checkbox"
                    checked={allSelectableChecked}
                    aria-label="تحديد الكل في الفلتر الحالي"
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    disabled={selectableInFilter.length === 0 || isBulkSending}
                  />
                </th>
                <th>الاسم</th>
                <th>الموبايل</th>
                <th>كود الكاشير</th>
                <th>النقاط</th>
                <th>إجمالي المشتريات</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.map((c) => {
                const message = renderTemplateMessage(draftBody, c, publicBaseUrl);
                const waUrl = buildWhatsAppUrl(c.phone, message);
                const isSent = Boolean(sentPhones[c.phone]);
                const optedOut = isOptedOut(c);
                const isBusy = optOutBusyPhone === c.phone;
                return (
                  <tr key={c.phone}>
                    <td className="col-check">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedPhones[c.phone])}
                        aria-label={`تحديد ${c.name || c.phone} للحملة`}
                        onChange={(e) => togglePhone(c.phone, e.target.checked)}
                        disabled={isBulkSending}
                      />
                    </td>
                    <td>
                      {c.name ?? '—'}
                      {optedOut ? <span className="tag">موقوف</span> : null}
                    </td>
                    <td dir="ltr" style={{ textAlign: 'right' }}>
                      {c.phone}
                    </td>
                    <td dir="ltr">{c.pos_code || '—'}</td>
                    <td>{Number(c.points ?? 0)}</td>
                    <td>{Number(c.lifetime_egp ?? 0).toFixed(2)} ج</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="ghost compact"
                          disabled={isBulkSending}
                          onClick={() => openCustomerDialog(c)}
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          className="ghost compact"
                          disabled={isBulkSending}
                          onClick={() => {
                            clearFeedback();
                            setUndoAdjustment(null);
                            setAdjustingCustomer(c);
                            setAdjustmentDelta('');
                            setAdjustmentReason('');
                          }}
                        >
                          تصحيح الرصيد
                        </button>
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
                        <div className="opt-out-cell">
                          <button
                            type="button"
                            className="ghost compact"
                            disabled={isBusy || isBulkSending}
                            onClick={() => toggleOptOut(c)}
                          >
                            {isBusy
                              ? 'جارٍ…'
                              : optedOut
                                ? 'تفعيل التلقائي'
                                : 'إيقاف التلقائي'}
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {customerDialog && (
        <div className="customer-modal-backdrop">
          <section
            className="customer-modal panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
          >
            <h2 id="customer-modal-title">
              {customerDialog === 'create' ? 'إضافة عميل' : 'تعديل بيانات العميل'}
            </h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void saveCustomer();
              }}
            >
              <label htmlFor="customer-name">اسم العميل</label>
              <input
                id="customer-name"
                required
                minLength={3}
                maxLength={80}
                pattern=".*\s+.*"
                title="اكتب الاسم الأول واسم العائلة على الأقل"
                value={customerDraft.name}
                onChange={(event) =>
                  setCustomerDraft((prev) => ({ ...prev, name: event.target.value }))
                }
              />
              <label htmlFor="customer-phone">رقم الموبايل</label>
              <input
                id="customer-phone"
                type="tel"
                inputMode="tel"
                required
                dir="ltr"
                maxLength={20}
                value={customerDraft.phone}
                readOnly={customerDialog !== 'create'}
                onChange={(event) =>
                  setCustomerDraft((prev) => ({ ...prev, phone: event.target.value }))
                }
              />
              <p className="muted">رقم مصري مثل 01012345678 أو +201012345678.</p>
              <label htmlFor="customer-pos-code">كود الكاشير (اختياري)</label>
              <input
                id="customer-pos-code"
                maxLength={80}
                dir="ltr"
                value={customerDraft.pos_code}
                onChange={(event) =>
                  setCustomerDraft((prev) => ({ ...prev, pos_code: event.target.value }))
                }
              />
              <div className="campaign-actions">
                <button type="submit" disabled={customerBusy}>
                  {customerBusy ? 'جارٍ الحفظ…' : 'حفظ'}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={customerBusy}
                  onClick={() => setCustomerDialog(null)}
                >
                  إلغاء
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {adjustingCustomer && (
        <div className="customer-modal-backdrop">
          <section
            className="customer-modal panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="adjustment-modal-title"
          >
            <h2 id="adjustment-modal-title">تصحيح الرصيد</h2>
            <p className="muted">
              {adjustingCustomer.name || adjustingCustomer.phone} — الرصيد الحالي{' '}
              {Number(adjustingCustomer.points ?? 0)} نقطة
            </p>
            <label htmlFor="adjustment-delta">عدد النقاط (+ إضافة، − خصم)</label>
            <input
              id="adjustment-delta"
              type="number"
              step="1"
              value={adjustmentDelta}
              onChange={(event) => setAdjustmentDelta(event.target.value)}
              placeholder="مثال: 10 أو -5"
            />
            <label htmlFor="adjustment-reason">السبب</label>
            <textarea
              id="adjustment-reason"
              rows={3}
              maxLength={300}
              value={adjustmentReason}
              onChange={(event) => setAdjustmentReason(event.target.value)}
            />
            <div className="campaign-actions">
              <button type="button" disabled={adjustmentBusy} onClick={submitAdjustment}>
                {adjustmentBusy ? 'جارٍ الحفظ…' : 'حفظ التصحيح'}
              </button>
              <button
                type="button"
                className="ghost"
                disabled={adjustmentBusy}
                onClick={() => setAdjustingCustomer(null)}
              >
                إلغاء
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
