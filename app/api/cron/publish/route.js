import { NextResponse } from 'next/server';
import { del } from '@vercel/blob';
import { isAuthed } from '@/lib/auth';
import { listJobs, saveJob } from '@/lib/db';
import { publishJob } from '@/lib/pipeline';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Publishes every ready video whose scheduled time has arrived.
async function handle(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const jobs = await listJobs(200);
    const now = Date.now();

    for (const j of jobs) {
      if (j.status === 'rendering' && now - j.createdAt > 60 * 60000) {
        j.status = 'failed';
        j.error = 'Render timed out (check the GitHub Actions run)';
        await saveJob(j);
      } else if (j.status === 'publishing' && now - (j.updatedAt || 0) > 15 * 60000) {
        j.status = 'ready';
        await saveJob(j);
      }
    }

    const due = jobs
      .filter((j) => j.status === 'ready' && j.videoUrl && (j.scheduledAt || 0) <= now)
      .sort((a, b) => a.scheduledAt - b.scheduledAt);

    const started = Date.now();
    const processed = [];
    for (const j of due) {
      if (Date.now() - started > 150000) break;
      const done = await publishJob(j);
      processed.push({ id: done.id, status: done.status, error: done.error || null });
    }

    // Free storage: remove videos that were published more than KEEP_DAYS ago.
    const keepMs = Number(process.env.KEEP_DAYS || 3) * 86400000;
    let cleaned = 0;
    for (const j of jobs) {
      if (j.status === 'published' && j.videoUrl && j.publishedAt && now - j.publishedAt > keepMs) {
        try {
          await del(j.videoUrl);
        } catch {}
        j.videoUrl = null;
        j.videoRemoved = true;
        await saveJob(j);
        cleaned++;
      }
    }

    return NextResponse.json({ checked: jobs.length, due: due.length, processed, cleaned });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
