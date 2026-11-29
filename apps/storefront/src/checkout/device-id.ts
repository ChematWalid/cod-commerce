import { DEVICE_ID_STORAGE_KEY } from './constants';

/** The part of `Storage` the device id uses, so tests pass a fake. */
export interface DeviceIdStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let pageId: string | undefined;

/** One id per page load, so a retry without storage replays as the same device (D3409) instead of a new one. */
const pageDeviceId = (): string => (pageId ??= crypto.randomUUID());

/**
 * This browser's device id for order drafts: the uuid stored under `cod.device.v1`, or a new one, stored when the
 * browser lets it. Without storage it answers the same id for the whole page; the order still goes through.
 */
export function deviceIdOf(storage: DeviceIdStorage | null, newId: () => string = pageDeviceId): string {
  const stored = storage?.getItem(DEVICE_ID_STORAGE_KEY) ?? null;
  if (stored !== null && UUID_FORMAT.test(stored)) return stored;
  const id = newId();
  try {
    storage?.setItem(DEVICE_ID_STORAGE_KEY, id);
  } catch (error) {
    const errorClass = error instanceof Error ? error.name : typeof error;
    console.warn(JSON.stringify({ level: 'warn', event: 'storefront.checkout.device_id_unsaved', errorClass }));
  }
  return id;
}
