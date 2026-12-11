import { getSetting } from './db.js';

async function safe(key) {
  try {
    return await getSetting(key);
  } catch {
    return null;
  }
}

// Connected accounts. Dashboard connections (stored in Neon) win over env variables.
export async function getAccounts() {
  const [yt, ig, fb] = await Promise.all([safe('youtube'), safe('instagram'), safe('facebook')]);
  const env = process.env;

  let youtube = null;
  const refreshToken = yt?.refreshToken || env.YT_REFRESH_TOKEN;
  if (env.YT_CLIENT_ID && env.YT_CLIENT_SECRET && refreshToken) {
    youtube = {
      clientId: env.YT_CLIENT_ID,
      clientSecret: env.YT_CLIENT_SECRET,
      refreshToken,
      title: yt?.title || null,
      channelId: yt?.channelId || null,
      thumb: yt?.thumb || null,
      source: yt?.refreshToken ? 'app' : 'env',
    };
  }

  let instagram = null;
  if (ig?.token && ig?.userId) instagram = { ...ig, source: 'app' };
  else if (env.IG_USER_ID && env.IG_ACCESS_TOKEN) {
    instagram = { userId: env.IG_USER_ID, token: env.IG_ACCESS_TOKEN, username: null, source: 'env' };
  }

  const facebook = fb?.token && fb?.pageId ? { ...fb, source: 'app' } : null;

  return { youtube, instagram, facebook };
}

// Safe copy for the browser (no tokens)
export function publicAccounts(a) {
  return {
    youtube: a.youtube && {
      title: a.youtube.title,
      channelId: a.youtube.channelId,
      thumb: a.youtube.thumb,
      source: a.youtube.source,
    },
    instagram: a.instagram && { username: a.instagram.username, userId: a.instagram.userId, source: a.instagram.source },
    facebook: a.facebook && { title: a.facebook.title, pageId: a.facebook.pageId },
  };
}
