const GRAPH = () => `https://graph.facebook.com/${process.env.GRAPH_VERSION || 'v23.0'}`;

async function call(token, path, params, method = 'POST') {
  const url = new URL(`${GRAPH()}/${path}`);
  const init = { method };
  const all = { ...params, access_token: token };
  if (method === 'GET') Object.entries(all).forEach(([k, v]) => url.searchParams.set(k, v));
  else init.body = new URLSearchParams(all);
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Instagram: ${j.error?.message || r.status}`);
  return j;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Publishes a Reel from a public video URL.
export async function uploadToInstagram({ account, videoUrl, caption }) {
  const { userId, token } = account;
  const container = await call(token, `${userId}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption.slice(0, 2200),
    share_to_feed: 'true',
  });

  for (let i = 0; i < 36; i++) {
    await sleep(5000);
    const s = await call(token, container.id, { fields: 'status_code,status' }, 'GET');
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') {
      throw new Error(`Instagram processing failed: ${s.status || s.status_code}`);
    }
    if (i === 35) throw new Error('Instagram processing timed out');
  }

  const pub = await call(token, `${userId}/media_publish`, { creation_id: container.id });
  return { id: pub.id };
}
