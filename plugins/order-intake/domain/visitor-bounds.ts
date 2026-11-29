import type { Attribution } from '@cod/shared';
import { VISITOR_ATTRIBUTION_MAX_BYTES, VISITOR_PATH_MAX_BYTES, VISITOR_REFERRER_MAX_BYTES } from './visitor-constants';

/*
 * Byte bounds of what one page view writes (#355, #356): the shared contract counts characters, so four-byte text
 * passes it at four times the weight. The stream entry, the `visitor_event` row and the `visitor_session` row are kept
 * small here, at the domain boundary, whatever the body was.
 */

const encoder = new TextEncoder();

const bytesOf = (text: string): number => encoder.encode(text).length;

/** `text` cut to at most `maxBytes` of UTF-8, never inside a character. */
export function clipUtf8(text: string, maxBytes: number): string {
  if (bytesOf(text) <= maxBytes) return text;
  let used = 0;
  let clipped = '';
  for (const character of text) {
    used += bytesOf(character);
    if (used > maxBytes) break;
    clipped += character;
  }
  return clipped;
}

/** A page view's path, clipped to {@link VISITOR_PATH_MAX_BYTES}. */
export const boundedPath = (path: string): string => clipUtf8(path, VISITOR_PATH_MAX_BYTES);

/** A referrer, clipped to {@link VISITOR_REFERRER_MAX_BYTES}. */
export const boundedReferrer = (referrer: string | null): string | null =>
  referrer === null ? null : clipUtf8(referrer, VISITOR_REFERRER_MAX_BYTES);

/** The attribution, or `null` when its JSON outweighs {@link VISITOR_ATTRIBUTION_MAX_BYTES} (cut JSON is no JSON). */
export const boundedAttribution = (attribution: Attribution | null): Attribution | null =>
  attribution !== null && bytesOf(JSON.stringify(attribution)) > VISITOR_ATTRIBUTION_MAX_BYTES ? null : attribution;
