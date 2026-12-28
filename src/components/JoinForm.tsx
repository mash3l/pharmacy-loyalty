'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function JoinForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/public/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'تعذر الاشتراك');
        setLoading(false);
        return;
      }
      const token = data.customer?.card_token;
      if (!token) {
        setError('تعذر فتح الكارت');
        setLoading(false);
        return;
      }
      router.push(`/card/${encodeURIComponent(token)}`);
    } catch {
      setError('تعذر الاتصال بالخادم');
      setLoading(false);
    }
  }

  return (
    <form className="join-form" onSubmit={onSubmit}>
      <div>
        <label htmlFor="join-name">الاسم</label>
        <input
          id="join-name"
          type="text"
          autoComplete="name"
          placeholder="مثال: منى أحمد"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={3}
          maxLength={80}
          pattern=".*\s+.*"
          title="اكتبي الاسم الأول واسم العائلة على الأقل"
        />
        <p className="muted">اكتبي اسمك الأول واسم العائلة على الأقل.</p>
      </div>
      <div>
        <label htmlFor="join-phone">رقم الموبايل</label>
        <input
          id="join-phone"
          type="tel"
          inputMode="numeric"
          dir="ltr"
          autoComplete="tel"
          maxLength={20}
          placeholder="01012345678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
        <p className="muted">رقم موبايل مصري صالح، مثل 01012345678.</p>
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="join-cta" disabled={loading}>
        {loading ? 'جارٍ الاشتراك…' : 'اشترك الآن'}
      </button>
    </form>
  );
}
