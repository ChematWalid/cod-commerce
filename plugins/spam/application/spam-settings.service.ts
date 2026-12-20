import { SPAM_SETTINGS_DEFAULTS, type SpamSettingsInput } from '@cod/shared';
import { requireStore } from '../domain/spam-reach';
import type { SpamCaller } from './held-orders.service';
import type { SpamSettingsStore } from './ports/spam-lists.port';

/**
 * A store's spam settings (D4505): protection level and daily summary. Reading needs `orders.spam.view` on the store,
 * saving `orders.spam.manage` on it; the request's active store when none is named. A store that saved none reads the
 * defaults from the shared data table.
 */
export class SpamSettingsService {
  constructor(private readonly settings: SpamSettingsStore) {}

  /** @throws SpamStoreRefusedError for a store the caller does not view. */
  async get(caller: SpamCaller, storeId: string | undefined): Promise<SpamSettingsInput> {
    const store = requireStore(caller.reach.view, storeId ?? caller.activeStoreId);
    return (await this.settings.find(caller.scope, store)) ?? { ...SPAM_SETTINGS_DEFAULTS };
  }

  /** @throws SpamStoreRefusedError for a store the caller does not manage. */
  async save(caller: SpamCaller, storeId: string | undefined, input: SpamSettingsInput): Promise<SpamSettingsInput> {
    const store = requireStore(caller.reach.manage, storeId ?? caller.activeStoreId);
    await this.settings.save(caller.scope, store, input);
    return input;
  }
}
