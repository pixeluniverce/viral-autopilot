import { NextResponse } from 'next/server';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { isWorker } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// The GitHub worker asks for a short-lived upload permission here, so GitHub never needs
// the real BLOB_READ_WRITE_TOKEN (which Vercel hides when it is marked Sensitive).
export async function POST(req) {
  if (!isWorker(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { pathname } = await req.json();
    if (!/^videos\/[A-Za-z0-9._-]+\.mp4$/.test(pathname || '')) {
      return NextResponse.json({ error: 'Bad pathname' }, { status: 400 });
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json({ error: 'BLOB_READ_WRITE_TOKEN is missing in Vercel (connect Blob to the project and redeploy)' }, { status: 500 });
    }
    const clientToken = await generateClientTokenFromReadWriteToken({
      token: process.env.BLOB_READ_WRITE_TOKEN,
      pathname,
      allowedContentTypes: ['video/mp4'],
      maximumSizeInBytes: 300 * 1024 * 1024,
      validUntil: Date.now() + 30 * 60 * 1000,
    });
    return NextResponse.json({ clientToken });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}
