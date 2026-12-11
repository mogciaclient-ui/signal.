import {NextRequest, NextResponse} from 'next/server';
import {localPreview, previewEnabled} from './lib/local-preview';
export async function proxy(req: NextRequest) {
  if (!previewEnabled()) return NextResponse.next();
  return localPreview(req);
}
export const config = {matcher: '/api/:path*'};
