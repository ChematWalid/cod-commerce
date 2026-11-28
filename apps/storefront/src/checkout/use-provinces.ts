'use client';

import { type Province, provinceSchema, STOREFRONT_RELAY_PATHS, type Town } from '@cod/shared';
import { useCallback, useSyncExternalStore } from 'react';

/** A geo read: loading, the data, or failed (the form then shows "could not compute"; a later read retries). */
export type GeoLoad<T> =
  { readonly status: 'loading' } | { readonly status: 'ready'; readonly data: T } | { readonly status: 'failed' };

const LOADING: GeoLoad<never> = { status: 'loading' };
const FAILED: GeoLoad<never> = { status: 'failed' };
const IDLE_TOWNS: GeoLoad<readonly Town[]> = { status: 'ready', data: [] };

/** Each relay URL's read, shared by every form of the page: the relay caches per store, this caches per page. */
const loads = new Map<string, GeoLoad<unknown>>();
const listeners = new Set<() => void>();

class GeoReadError extends Error {
  override readonly name = 'GeoReadError';
}

function settle(url: string, load: GeoLoad<unknown>): void {
  loads.set(url, load);
  listeners.forEach((listener) => {
    listener();
  });
}

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new GeoReadError(`geo read answered ${String(response.status)}`);
  return (await response.json()) as unknown;
}

function startLoad(url: string, parse: (json: unknown) => unknown): void {
  const known = loads.get(url);
  if (known !== undefined && known.status !== 'failed') return;
  // No notification: an unread URL already reads as loading.
  loads.set(url, LOADING);
  readJson(url)
    .then(parse)
    .then(
      (data) => {
        settle(url, { status: 'ready', data });
      },
      (error: unknown) => {
        const errorClass = error instanceof Error ? error.name : typeof error;
        console.warn(JSON.stringify({ level: 'warn', event: 'storefront.checkout.geo_failed', errorClass }));
        settle(url, FAILED);
      },
    );
}

function useGeo<T>(url: string | null, parse: (json: unknown) => T, idle: GeoLoad<T>): GeoLoad<T> {
  const subscribe = useCallback(
    (listener: () => void): (() => void) => {
      listeners.add(listener);
      if (url !== null) startLoad(url, parse);
      return () => listeners.delete(listener);
    },
    [url, parse],
  );
  const snapshot = (): GeoLoad<T> => (url === null ? idle : ((loads.get(url) as GeoLoad<T> | undefined) ?? LOADING));
  return useSyncExternalStore(subscribe, snapshot, () => (url === null ? idle : LOADING));
}

const provinceListSchema = provinceSchema.array();

function parseProvinces(json: unknown): readonly Province[] {
  return provinceListSchema.parse(json);
}

function parseTowns(json: unknown): readonly Town[] {
  return provinceSchema.parse(json).towns ?? [];
}

/** The wilayas this store delivers to, from P3.S1's data through the same-origin relay (D3305). */
export function useProvinces(): GeoLoad<readonly Province[]> {
  return useGeo(STOREFRONT_RELAY_PATHS.provinces, parseProvinces, LOADING);
}

/** The communes of the wilaya `code`; none before a wilaya is chosen. */
export function useCommunes(code: string | null): GeoLoad<readonly Town[]> {
  const url = code === null ? null : `${STOREFRONT_RELAY_PATHS.provinces}/${encodeURIComponent(code)}`;
  return useGeo(url, parseTowns, IDLE_TOWNS);
}
