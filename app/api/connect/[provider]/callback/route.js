import { NextResponse } from 'next/server';
import { originFrom, consumeState, youtubeCallback, facebookCallback } from '@/lib/oauth';

export const dynamic = 'force-dynamic';

// Google / Facebook send the person back here after they allow access.
export async function GET(req, { params }) {
  const { provider } = await params;
  const origin = originFrom(req);
  const back = (q) => NextResponse.redirect(`${origin}/?${q}`);

  try {
    const sp = new URL(req.url).searchParams;
    if (sp.get('error')) throw new Error(sp.get('error_description') || sp.get('error'));
    const saved = await consumeState(sp.get('state'), provider);
    const code = sp.get('code');
    if (!code) throw new Error('No authorization code received');

    if (provider === 'youtube') {
      const name = await youtubeCallback(code, saved.redirectUri);
      return back(`connected=${encodeURIComponent('YouTube: ' + name)}`);
    }
    if (provider === 'facebook') {
      const r = await facebookCallback(code, saved.redirectUri);
      const label = `Facebook page: ${r.page}` + (r.instagram ? ` + Instagram @${r.instagram}` : ' (no Instagram business account found on this page)');
      return back(`connected=${encodeURIComponent(label)}`);
    }
    throw new Error('Unknown provider');
  } catch (e) {
    return back(`connect_error=${encodeURIComponent(String(e.message || e).slice(0, 300))}`);
  }
}
