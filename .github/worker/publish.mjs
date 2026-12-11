// Uploads rendered videos to Vercel Blob and reports back to the app.
//   node publish.mjs        -> upload out/result.json items + callback
//   node publish.mjs fail   -> report a failed run
import fs from 'node:fs';

const APP_URL = (process.env.APP_URL || '').replace(/\/$/, '');
const JOB_ID = process.env.JOB_ID;
const HEADERS = { 'content-type': 'application/json', 'x-worker-secret': process.env.WORKER_SECRET || '' };

async function callback(body) {
  const r = await fetch(`${APP_URL}/api/callback`, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Callback failed: ${r.status} ${await r.text()}`);
}

// If the real token is not available in GitHub, ask the app for a short-lived upload token.
async function clientTokenFor(pathname) {
  const r = await fetch(`${APP_URL}/api/blob-token`, { method: 'POST', headers: HEADERS, body: JSON.stringify({ pathname }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.clientToken) throw new Error(`Upload permission failed: ${r.status} ${j.error || ''}`);
  return j.clientToken;
}

if (process.argv[2] === 'fail') {
  let tail = '';
  try {
    tail = fs.readFileSync('run.log', 'utf8').trim().split('\n').slice(-8).join(' | ').slice(-520);
  } catch {}
  const msg = `${tail || 'Render failed'} -- run: ${process.env.RUN_URL || ''}`;
  await callback({ jobId: JOB_ID, ok: false, error: msg });
  console.log('Reported failure');
} else {
  const directToken = (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  const mod = directToken ? await import('@vercel/blob') : await import('@vercel/blob/client');
  const put = mod.put;
  if (!put) throw new Error('@vercel/blob put() not found');

  const data = JSON.parse(fs.readFileSync('out/result.json', 'utf8'));
  const results = [];
  for (let i = 0; i < data.results.length; i++) {
    const item = data.results[i];
    const body = fs.readFileSync(item.file);
    const pathname = `videos/${JOB_ID}-${i}-${Date.now()}.mp4`;
    const token = directToken || (await clientTokenFor(pathname));
    const blob = await put(pathname, body, {
      access: 'public',
      contentType: 'video/mp4',
      token,
      multipart: body.length > 20 * 1024 * 1024,
    });
    results.push({
      videoUrl: blob.url,
      title: item.title,
      description: item.description,
      hashtags: item.hashtags,
      duration: item.duration,
    });
    console.log('Uploaded', blob.url);
  }
  await callback({ jobId: JOB_ID, ok: true, results });
  console.log('Callback sent');
}
