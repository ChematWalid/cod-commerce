import { TURNSTILE_ACTIONS } from '@cod/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { type ReactNode, Suspense } from 'react';
import { CHALLENGE_LANGUAGE_PARAM, CHALLENGE_PARENT_PARAM, widgetLanguageOf } from '../../src/challenge/messages';
import { parentOriginOf } from '../../src/challenge/parent-origin';
import { TurnstileWidget } from '../../src/challenge/turnstile-widget';
import { turnstileChallenge } from '../../src/config/storefront-env';
import type { NormalizedHost } from '../../src/tenancy/host';
import { storeResolver } from '../../src/tenancy/store-resolver-instance';

interface ChallengePageProps {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The id of the active store served on `host`, or `null`. */
async function activeStoreIdOf(host: NormalizedHost): Promise<string | null> {
  const store = await storeResolver.resolveByHost(host);
  return store?.status === 'active' ? store.storeId : null;
}

async function ChallengeContent({ searchParams }: ChallengePageProps): Promise<ReactNode> {
  // The query is read first: it makes the page per request, so no prerender bakes in the build's environment.
  const query = await searchParams;
  const raw = query[CHALLENGE_PARENT_PARAM];
  const challenge = turnstileChallenge();
  if (challenge === null) notFound();
  const parent = await parentOriginOf(typeof raw === 'string' ? raw : null, activeStoreIdOf, {
    allowHttp: challenge.httpParents,
  });
  if (parent === null) notFound();
  return (
    <TurnstileWidget
      siteKey={challenge.siteKey}
      action={TURNSTILE_ACTIONS.codSubmit}
      cData={parent.storeId}
      parentOrigin={parent.origin}
      language={widgetLanguageOf(query[CHALLENGE_LANGUAGE_PARAM])}
    />
  );
}

/**
 * The Turnstile challenge page (D3415), served on `challenge.<platformDomain>` only: the proxy rewrites that host's
 * root here before any store resolution, and answers `/challenge` 404 on every other host. It renders the widget
 * only for a `parent` origin that resolves to an active store, bound to that store (D3412), and posts tokens to that
 * exact origin. Per request, never cached.
 */
export default function ChallengePage({ searchParams }: ChallengePageProps): ReactNode {
  return (
    <Suspense fallback={null}>
      <ChallengeContent searchParams={searchParams} />
    </Suspense>
  );
}
