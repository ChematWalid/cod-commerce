'use client';

import { STOREFRONT_RELAY_PATHS, type StorefrontPack, storefrontPackSchema } from '@cod/shared';
import { useSyncExternalStore } from 'react';
import { packWithAssetPaths } from '../catalog/catalog-images';
import { logClientIssue } from '../log/client-issue';

export interface PackLoad {
  readonly status: 'loading' | 'ready' | 'failed';
  readonly pack: StorefrontPack | undefined;
}

const NOT_FOUND = 404;
const NO_LONGER_SOLD: StorefrontPack = { positions: [] };

const loads = new Map<string, PackLoad>();
const listeners = new Set<() => void>();

class PackReadError extends Error {
  override readonly name = 'PackReadError';
}

function tellListeners(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

function settle(variantId: string, load: PackLoad): void {
  loads.set(variantId, load);
  tellListeners();
}

export async function fetchPack(fetchImpl: typeof fetch, variantId: string): Promise<StorefrontPack> {
  const response = await fetchImpl(`${STOREFRONT_RELAY_PATHS.pack}/${encodeURIComponent(variantId)}`, {
    credentials: 'same-origin',
  });
  if (response.status === NOT_FOUND) return NO_LONGER_SOLD;
  if (!response.ok) throw new PackReadError(`pack read answered ${String(response.status)}`);
  return packWithAssetPaths(storefrontPackSchema.parse(await response.json()));
}

export function reloadPack(variantId: string): void {
  const loading: PackLoad = { status: 'loading', pack: loads.get(variantId)?.pack };
  const finish = (load: PackLoad): void => {
    if (loads.get(variantId) === loading) settle(variantId, load);
  };
  settle(variantId, loading);
  fetchPack(window.fetch.bind(window), variantId).then(
    (pack) => {
      finish({ status: 'ready', pack });
    },
    (error: unknown) => {
      logClientIssue('storefront.pack.load_failed', error);
      finish({ status: 'failed', pack: loading.pack });
    },
  );
}

export function forgetPacks(variantIds: readonly string[]): void {
  variantIds.forEach((variantId) => loads.delete(variantId));
  tellListeners();
}

export const packLoadOf = (variantId: string): PackLoad | undefined => loads.get(variantId);

function subscribePacks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const noLoad = (): undefined => undefined;

export function usePackLoad(variantId: string | undefined): PackLoad | undefined {
  const snapshot = (): PackLoad | undefined => (variantId === undefined ? undefined : packLoadOf(variantId));
  return useSyncExternalStore(subscribePacks, snapshot, noLoad);
}
