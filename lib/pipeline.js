import { saveJob, listJobs, newId } from './db.js';
import { dispatchRender } from './github.js';
import { uploadToYouTube } from './youtube.js';
import { uploadToInstagram } from './instagram.js';
import { uploadToFacebook } from './facebook.js';
import { pickLanguage } from './langs.js';
import { getAccounts } from './accounts.js';

// Platforms that are connected right now (and allowed by the optional TARGETS env)
export async function activeTargets(accounts) {
  const a = accounts || (await getAccounts());
  const wanted = (process.env.TARGETS || 'youtube,instagram,facebook').split(',').map((s) => s.trim());
  const out = [];
  if (wanted.includes('youtube') && a.youtube) out.push('youtube');
  if (wanted.includes('instagram') && a.instagram) out.push('instagram');
  if (wanted.includes('facebook') && a.facebook) out.push('facebook');
  return out;
}

// True when the last 3 render attempts all failed (stops the nightly planner from burning
// GitHub minutes and filling the queue with failed jobs until the problem is fixed).
export function renderPaused(jobs) {
  const tried = jobs.filter((j) => ['failed', 'ready', 'publishing', 'published'].includes(j.status)).slice(0, 3);
  return tried.length >= 3 && tried.every((j) => j.status === 'failed' && !j.videoUrl);
}

// Creates a job and asks GitHub Actions to render it.
export async function startJob({ mode, topic = '', url = '', count = 3, scheduledAt, language = '' }) {
  const allJobs = await listJobs(300);
  const recent = allJobs.slice(0, 15).map((j) => j.title || j.topic).filter(Boolean).join(' | ');
  const lang = pickLanguage(language, allJobs.filter((j) => j.mode === 'auto').length);
  const job = {
    id: newId(),
    mode,
    language: lang.key,
    languageName: lang.name,
    voice: lang.voice,
    topic,
    url,
    count,
    status: 'queued',
    scheduledAt,
    targets: await activeTargets(),
    published: {},
    attempts: 0,
    createdAt: Date.now(),
  };
  await saveJob(job);
  try {
    await dispatchRender(job, recent);
    job.status = 'rendering';
  } catch (e) {
    job.status = 'failed';
    job.error = String(e.message || e);
  }
  await saveJob(job);
  return job;
}

// Uploads one ready job to every connected platform that is not done yet.
export async function publishJob(job) {
  job.status = 'publishing';
  job.published = job.published || {};
  await saveJob(job);

  const accounts = await getAccounts();
  job.targets = await activeTargets(accounts); // use whatever is connected right now

  const hashtags = job.hashtags || [];
  const caption = `${job.title}\n\n${job.description || ''}\n\n${hashtags.join(' ')}`.trim();
  const pending = job.targets.filter((t) => !job.published[t]);

  const results = await Promise.allSettled(
    pending.map(async (t) => {
      if (t === 'youtube') {
        return uploadToYouTube({
          account: accounts.youtube,
          videoUrl: job.videoUrl,
          title: job.title,
          description: job.description,
          hashtags,
        });
      }
      if (t === 'instagram') return uploadToInstagram({ account: accounts.instagram, videoUrl: job.videoUrl, caption });
      return uploadToFacebook({ account: accounts.facebook, videoUrl: job.videoUrl, description: caption });
    })
  );

  const errors = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') job.published[pending[i]] = r.value;
    else errors.push(`${pending[i]}: ${r.reason?.message || r.reason}`);
  });

  job.attempts = (job.attempts || 0) + 1;
  const allDone = job.targets.length > 0 && job.targets.every((t) => job.published[t]);

  if (allDone) {
    job.status = 'published';
    job.error = null;
    job.publishedAt = Date.now();
    // The video file stays downloadable for KEEP_DAYS (default 3), then the cron removes it.
  } else if (!job.targets.length) {
    job.status = 'failed';
    job.error = 'No account is connected. Open "Connected accounts" in the dashboard and connect one.';
  } else {
    job.error = errors.join(' | ');
    if (job.attempts >= 3) job.status = 'failed';
    else {
      job.status = 'ready';
      job.scheduledAt = Date.now() + 15 * 60000; // retry later
    }
  }
  await saveJob(job);
  return job;
}
