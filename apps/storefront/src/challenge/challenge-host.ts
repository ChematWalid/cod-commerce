import { hostOfSubdomain, type NormalizedHost } from '@cod/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { CDN_CACHE_CONTROL_HEADER, UNCACHED_CDN_CACHE_CONTROL } from '../tenancy/cdn-cache-control';
import { NOT_FOUND_PATH } from '../tenancy/internal-paths';
import { CHALLENGE_ROUTE_PATH, CHALLENGE_SUBDOMAIN } from './messages';

/** Whether `host` is the challenge host of `platformDomain` (`challenge.<platformDomain>`, D3415). */
export function isChallengeHost(host: NormalizedHost | null, platformDomain: string): boolean {
  return host !== null && host === hostOfSubdomain(CHALLENGE_SUBDOMAIN, platformDomain);
}

/**
 * The challenge host's answer, decided before any store resolution: its root, query kept, rewrites to the challenge
 * route and is never stored at the edge; any other path is the not-found page.
 */
export function rewriteChallengeHost(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  if (url.pathname !== '/') {
    url.pathname = NOT_FOUND_PATH;
    return NextResponse.rewrite(url);
  }
  url.pathname = CHALLENGE_ROUTE_PATH;
  const response = NextResponse.rewrite(url);
  response.headers.set(CDN_CACHE_CONTROL_HEADER, UNCACHED_CDN_CACHE_CONTROL);
  return response;
}
