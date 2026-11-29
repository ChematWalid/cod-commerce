import { attributionSchema, type PublicOrderDraftInput } from '@cod/shared';
import { AD_ID_QUERY_PARAMS, ATTRIBUTION_QUERY_FIELDS, ATTRIBUTION_STORAGE_KEY } from './constants';

/** A draft's attribution block as the client writes it; the server clips and cleans it (D3429). */
export type DraftAttribution = NonNullable<PublicOrderDraftInput['attribution']>;

/** Where the buyer landed: the page URL and the browser's referrer. */
export interface Landing {
  readonly href: string;
  readonly referrer: string;
}

/** The part of `Storage` the attribution uses, so tests pass a fake. */
export interface AttributionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function logAttributionIssue(event: string, error: unknown): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
}

/** The referrer when it is another site; the store's own pages say nothing about where the buyer came from. */
function externalReferrer(landing: URL, referrer: string): string | undefined {
  if (!URL.canParse(referrer)) return undefined;
  return new URL(referrer).origin === landing.origin ? undefined : referrer;
}

/** The attribution of a landing: its `utm_*`, the first ad click id, the external referrer; `{}` when none. */
function attributionOfLanding({ href, referrer }: Landing): DraftAttribution {
  if (!URL.canParse(href)) return {};
  const url = new URL(href);
  // The browser's own landing URL, read after hydration: a cached server render never sees the query (ADR 0006).
  const query = new URLSearchParams(url.search);
  const utm = Object.entries(ATTRIBUTION_QUERY_FIELDS).flatMap(([field, param]) => {
    const value = query.get(param);
    return value === null || value === '' ? [] : [[field, value] as const];
  });
  const [adId] = AD_ID_QUERY_PARAMS.flatMap((param) => {
    const value = query.get(param);
    return value === null || value === '' ? [] : [value];
  });
  const fromSite = externalReferrer(url, referrer);
  return {
    ...Object.fromEntries(utm),
    ...(fromSite !== undefined && { referrer: fromSite }),
    ...(adId !== undefined && { adId }),
  };
}

/** The stored attribution, re-checked; unreadable text another script wrote is no attribution. */
function storedAttribution(text: string): DraftAttribution {
  try {
    const parsed = attributionSchema.safeParse(JSON.parse(text) as unknown);
    return parsed.success ? parsed.data : {};
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return {};
  }
}

const orNothing = (attribution: DraftAttribution): DraftAttribution | undefined =>
  Object.values(attribution).some((value: unknown) => value !== undefined) ? attribution : undefined;

function saved(storage: AttributionStorage | null, attribution: DraftAttribution): void {
  try {
    storage?.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
  } catch (error) {
    logAttributionIssue('storefront.checkout.attribution_unsaved', error);
  }
}

/**
 * This session's attribution (D3420): captured once, from the first page the session loads, and kept in
 * `sessionStorage` so a later page, the checkout included, never reads its own URL as the landing. A landing without
 * attribution is kept too, as `{}`. It is untrusted data the merchant sees, never a price or acceptance input.
 *
 * @returns the attribution, or `undefined` when the landing carried none
 */
export function sessionAttribution(storage: AttributionStorage | null, landing: Landing): DraftAttribution | undefined {
  const stored = storage?.getItem(ATTRIBUTION_STORAGE_KEY) ?? null;
  if (stored !== null) return orNothing(storedAttribution(stored));
  const captured = attributionOfLanding(landing);
  saved(storage, captured);
  return orNothing(captured);
}

/** This tab's `sessionStorage`, or none when the browser blocks it. */
export function attributionStorage(): AttributionStorage | null {
  try {
    return window.sessionStorage;
  } catch (error) {
    logAttributionIssue('storefront.checkout.session_unavailable', error);
    return null;
  }
}

/** Captures this session's attribution from the current page, once; later calls read what was captured. */
export function captureSessionAttribution(): DraftAttribution | undefined {
  return sessionAttribution(attributionStorage(), { href: window.location.href, referrer: document.referrer });
}
