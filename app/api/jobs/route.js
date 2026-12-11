import { NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { listJobs, deleteJob } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json({ jobs: await listJobs(100) });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}

// { action: 'clear-failed' } removes every failed item from the queue
export async function POST(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { action } = await req.json().catch(() => ({}));
  if (action !== 'clear-failed') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  const jobs = await listJobs(500);
  const failed = jobs.filter((j) => j.status === 'failed');
  for (const j of failed) await deleteJob(j.id);
  return NextResponse.json({ removed: failed.length });
}
