const GRAPH = () => `https://graph.facebook.com/${process.env.GRAPH_VERSION || 'v23.0'}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, params, headers = {}) {
  const r = await fetch(url, { method: 'POST', headers, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j;
}

// Publishes a Reel to your Facebook Page (falls back to a normal video post).
export async function uploadToFacebook({ account, videoUrl, description }) {
  const { pageId, token } = account;
  const text = (description || '').slice(0, 2000);

  try {
    const start = await post(`${GRAPH()}/${pageId}/video_reels`, { upload_phase: 'start', access_token: token });
    const up = await fetch(start.upload_url, {
      method: 'POST',
      headers: { Authorization: `OAuth ${token}`, file_url: videoUrl },
    });
    const upJson = await up.json().catch(() => ({}));
    if (!up.ok || upJson.success === false) throw new Error(`reel upload failed (${up.status})`);

    let lastErr;
    for (let i = 0; i < 8; i++) {
      try {
        await post(`${GRAPH()}/${pageId}/video_reels`, {
          upload_phase: 'finish',
          video_id: start.video_id,
          video_state: 'PUBLISHED',
          description: text,
          access_token: token,
        });
        return { id: start.video_id, url: `https://www.facebook.com/reel/${start.video_id}` };
      } catch (e) {
        lastErr = e;
        await sleep(6000);
      }
    }
    throw lastErr;
  } catch (reelErr) {
    try {
      const j = await post(`${GRAPH()}/${pageId}/videos`, {
        file_url: videoUrl,
        description: text,
        access_token: token,
      });
      return { id: j.id, url: `https://www.facebook.com/${j.id}` };
    } catch (e) {
      throw new Error(`Facebook: ${reelErr.message} / ${e.message}`);
    }
  }
}
