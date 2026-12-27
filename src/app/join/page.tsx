import type { Metadata } from 'next';
import JoinForm from '@/components/JoinForm';

export const metadata: Metadata = {
  title: 'اشتركي في ولاء الصيدلية',
  description: 'سجّلي بياناتك وافتحي كارت النقاط والمكافآت',
};

export default function JoinPage() {
  return (
    <main className="public-shell">
      <div className="public-glow" aria-hidden />
      <section className="public-card join-hero">
        <p className="public-kicker">برنامج الولاء</p>
        <h1 className="public-brand">ولاء الصيدلية</h1>
        <p className="public-lead">
          اشتركي مرة واحدة، واجمعي نقاط مع كل زيارة، واصرفي مكافآت حقيقية.
        </p>
        <JoinForm />
      </section>
    </main>
  );
}
