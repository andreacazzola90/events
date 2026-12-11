import { NextResponse } from 'next/server';
import { withAuth } from '../../../../../lib/auth-helpers';
import { prisma } from '../../../../../lib/prisma';
import {
  INSTAGRAM_OAUTH_STATE_COOKIE, instagramAppOrigin, instagramOAuthUrl, instagramScanConfigured, newInstagramOAuthState,
} from '../../../../../../lib/instagram-scan-connection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withAuth(async userId => {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, type: true } });
    if (user?.role !== 'admin' && user?.type !== 'admin') return NextResponse.json({ error: 'Accesso negato' }, { status: 403 });
    if (!instagramScanConfigured()) {
      return NextResponse.json({ error: 'instagram_not_configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const includePublishing = new URL(request.url).searchParams.get('publishing') === '1';
    const state = newInstagramOAuthState();
    const response = NextResponse.redirect(instagramOAuthUrl(state, includePublishing), 302);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(INSTAGRAM_OAUTH_STATE_COOKIE, `${userId}.${state}.${includePublishing ? 'publishing' : 'scan'}`, {
      httpOnly: true, sameSite: 'lax', secure: instagramAppOrigin().startsWith('https:'),
      path: '/api/admin/instagram-scan/oauth', maxAge: 600,
    });
    return response;
  });
}
