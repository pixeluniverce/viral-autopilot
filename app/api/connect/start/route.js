import { NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import {
  originFrom,
  redirectUriFor,
  makeState,
  youtubeReady,
  youtubeAuthUrl,
  facebookReady,
  facebookAuthUrl,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

// Returns the Google / Facebook login URL for the "Connect" buttons.
export async function POST(req) {
  if (!isAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { provider } = await req.json().catch(() => ({}));
    const origin = originFrom(req);

    if (provider === 'youtube') {
      if (!youtubeReady()) {
        return NextResponse.json({ error: 'Add YT_CLIENT_ID and YT_CLIENT_SECRET in Vercel first, then redeploy.' }, { status: 400 });
      }
      const redirectUri = redirectUriFor(origin, 'youtube');
      const state = await makeState('youtube', redirectUri);
      return NextResponse.json({ url: youtubeAuthUrl(redirectUri, state) });
    }

    if (provider === 'facebook') {
      if (!facebookReady()) {
        return NextResponse.json({ error: 'Add FB_APP_ID and FB_APP_SECRET in Vercel first, then redeploy.' }, { status: 400 });
      }
      const redirectUri = redirectUriFor(origin, 'facebook');
      const state = await makeState('facebook', redirectUri);
      return NextResponse.json({ url: facebookAuthUrl(redirectUri, state) });
    }

    return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}
