import { NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { deleteSetting } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { provider } = await req.json().catch(() => ({}));
  if (!['youtube', 'instagram', 'facebook'].includes(provider)) {
    return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
  }
  await deleteSetting(provider);
  return NextResponse.json({ ok: true });
}
