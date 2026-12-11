import { NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { dbConfigured } from '@/lib/db';
import { upcomingSlots } from '@/lib/slots';
import { listJobs } from '@/lib/db';
import { renderPaused } from '@/lib/pipeline';
import { getAccounts, publicAccounts } from '@/lib/accounts';
import { originFrom, redirectUriFor, youtubeReady, facebookReady } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const origin = originFrom(req);
  const accounts = dbConfigured ? await getAccounts() : { youtube: null, instagram: null, facebook: null };
  const paused = dbConfigured ? renderPaused(await listJobs(10).catch(() => [])) : false;
  return NextResponse.json({
    renderPaused: paused,
    redis: dbConfigured,
    blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    github: Boolean(process.env.GH_TOKEN && process.env.GH_REPO),
    accounts: publicAccounts(accounts),
    youtubeApp: youtubeReady(),
    facebookApp: facebookReady(),
    redirectUris: {
      youtube: redirectUriFor(origin, 'youtube'),
      facebook: redirectUriFor(origin, 'facebook'),
    },
    postTimes: process.env.POST_TIMES || '09:00,13:00,19:00',
    timezone: process.env.TIMEZONE || 'Asia/Kolkata',
    nextSlots: upcomingSlots(2).slice(0, 4),
  });
}
