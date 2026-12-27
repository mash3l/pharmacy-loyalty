'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/', label: 'نقطة البيع' },
  { href: '/rules', label: 'النقاط والمكافآت' },
  { href: '/customers', label: 'العملاء' },
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      <div className="wrap">
        <span className="brand">ولاء الصيدلية</span>
        {links.map(l => (
          <Link key={l.href} href={l.href} aria-current={path === l.href ? 'page' : undefined}>{l.label}</Link>
        ))}
        <form onSubmit={async e => { e.preventDefault(); await fetch('/api/staff/logout', { method: 'POST' }); window.location.href = '/login'; }}><button className="ghost" style={{ color: '#cfe0da', borderColor: '#5d6b67' }}>خروج</button></form>
      </div>
    </nav>
  );
}
