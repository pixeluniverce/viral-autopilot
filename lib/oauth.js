import { randomBytes } from 'node:crypto';
import { getSetting, setSetting, deleteSetting } from './db.js';

const GRAPH = () => `https://graph.facebook.com/${process.env.GRAPH_VERSION || 'v23.0'}`;

export function originFrom(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export const redirectUriFor = (origin, provider) => `${origin}/api/connect/${provider}/callback`;

export async function makeState(provider, redirectUri) {
  const state = randomBytes(18).toString('hex');
  await setSetting(`state:${state}`, { provider, redirectUri, exp: Date.now() + 15 * 60000 });
  return state;
}

export async function consumeState(state, provider) {
  if (!state) throw new Error('Missing state');
  const s = await getSetting(`state:${state}`);
  await deleteSetting(`state:${state}`);
  if (!s || s.provider !== provider || s.exp < Date.now()) throw new Error('Connection link expired, try again');
  return s;
}

// ---------------- YouTube ----------------
export const youtubeReady = () => Boolean(process.env.YT_CLIENT_ID && process.env.YT_CLIENT_SECRET);

export function youtubeAuthUrl(redirectUri, state) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', process.env.YT_CLIENT_ID);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set(
    'scope',
    'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly'
  );
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent select_account');
  u.searchParams.set('state', state);
  return u.toString();
}

export async function youtubeCallback(code, redirectUri) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: process.env.YT_CLIENT_ID,
      client_secret: process.env.YT_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const t = await r.json();
  if (!r.ok) throw new Error(t.error_description || t.error || 'Google token exchange failed');
  if (!t.refresh_token) throw new Error('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.');

  const ch = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${t.access_token}` },
  });
  const cj = await ch.json();
  const item = cj.items?.[0];
  if (!item) throw new Error('This Google account has no YouTube channel. Create the channel first.');

  await setSetting('youtube', {
    refreshToken: t.refresh_token,
    channelId: item.id,
    title: item.snippet.title,
    thumb: item.snippet.thumbnails?.default?.url || null,
    connectedAt: Date.now(),
  });
  return item.snippet.title;
}

// ---------------- Facebook Page + Instagram ----------------
export const facebookReady = () => Boolean(process.env.FB_APP_ID && process.env.FB_APP_SECRET);

export function facebookAuthUrl(redirectUri, state) {
  const u = new URL(`https://www.facebook.com/${process.env.GRAPH_VERSION || 'v23.0'}/dialog/oauth`);
  u.searchParams.set('client_id', process.env.FB_APP_ID);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set(
    'scope',
    'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish'
  );
  return u.toString();
}

async function graphGet(path, params) {
  const u = new URL(`${GRAPH()}/${path}`);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message || `Facebook error ${r.status}`);
  return j;
}

export async function facebookCallback(code, redirectUri) {
  const short = await graphGet('oauth/access_token', {
    client_id: process.env.FB_APP_ID,
    client_secret: process.env.FB_APP_SECRET,
    redirect_uri: redirectUri,
    code,
  });
  const long = await graphGet('oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: process.env.FB_APP_ID,
    client_secret: process.env.FB_APP_SECRET,
    fb_exchange_token: short.access_token,
  });
  const pages = await graphGet('me/accounts', {
    fields: 'id,name,access_token,instagram_business_account{id,username}',
    limit: '50',
    access_token: long.access_token,
  });
  const list = pages.data || [];
  if (!list.length) {
    throw new Error('No Facebook Page found. Create a Page, then connect again and allow access to it.');
  }
  const wanted = process.env.FB_PAGE_ID;
  const page =
    list.find((p) => wanted && p.id === wanted) || list.find((p) => p.instagram_business_account) || list[0];

  // Page tokens made from a long-lived user token do not expire.
  await setSetting('facebook', { pageId: page.id, title: page.name, token: page.access_token, connectedAt: Date.now() });

  let ig = null;
  if (page.instagram_business_account) {
    ig = page.instagram_business_account;
    await setSetting('instagram', {
      userId: ig.id,
      username: ig.username,
      token: page.access_token,
      connectedAt: Date.now(),
    });
  }
  return { page: page.name, instagram: ig?.username || null };
}
