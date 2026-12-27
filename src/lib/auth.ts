import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

const COOKIE = 'staff_session';
const TTL_SECONDS = 60 * 60 * 12;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (32+ chars)');
  return s;
}
const sign = (payload: string) => crypto.createHmac('sha256', secret()).update(payload).digest('base64url');

export function checkPassword(input: string) {
  const expected = process.env.STAFF_PASSWORD || '';
  if (expected.length < 8) return false;
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function createSession() {
  const exp = String(Date.now() + TTL_SECONDS * 1000);
  (await cookies()).set(COOKIE, `${exp}.${sign(exp)}`, {
    httpOnly: true, sameSite: 'strict', path: '/', maxAge: TTL_SECONDS,
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function isStaff() {
  const v = (await cookies()).get(COOKIE)?.value;
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig) return false;
  const good = sign(exp);
  if (sig.length !== good.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(exp) > Date.now();
}

export async function guard() {
  if (await isStaff()) return null;
  return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
}
