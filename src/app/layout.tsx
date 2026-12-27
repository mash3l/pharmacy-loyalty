import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'ولاء الصيدلية', description: 'نقاط ومكافآت العملاء' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
