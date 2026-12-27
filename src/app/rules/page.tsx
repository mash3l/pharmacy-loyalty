import { redirect } from 'next/navigation';
import { isStaff } from '@/lib/auth';
import Nav from '@/components/Nav';
import RulesManager from '@/components/RulesManager';

export const dynamic = 'force-dynamic';

export default async function RulesPage() {
  if (!(await isStaff())) redirect('/login');
  return (
    <>
      <Nav />
      <div className="wrap">
        <RulesManager />
      </div>
    </>
  );
}