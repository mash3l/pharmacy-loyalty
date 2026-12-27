import { redirect } from 'next/navigation';
import { isStaff } from '@/lib/auth';
import Nav from '@/components/Nav';
import Pos from '@/components/Pos';

export const dynamic = 'force-dynamic';

export default async function Home() {
  if (!(await isStaff())) redirect('/login');
  return (<><Nav /><div className="wrap"><Pos /></div></>);
}
