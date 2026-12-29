import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { CANCEL_REASONS_QUERY_KEY, CUSTOM_STATUSES_QUERY_KEY, ORDER_SETTINGS_QUERY_KEY } from './constants';
import type { CancelReasonDto, CustomStatusDto, OrderSettingsDto } from './dto';
import type { ReasonForm, StatusForm } from './model/forms';

const STATUS_FIELDS = 'id kind name description color isActive';
const REASON_FIELDS = 'id name color askForNote archived sortOrder orderCount';
const SETTINGS_FIELDS = 'requireCancelReason useLabelStatuses carrierSilenceDays';

const STATUSES_QUERY = `query OrderOpsCustomStatuses { customStatuses { ${STATUS_FIELDS} } }`;
const REASONS_QUERY = `query OrderOpsCancelReasons { cancelReasons { ${REASON_FIELDS} } }`;
const SETTINGS_QUERY = `query OrderOpsSettings { orderSettings { ${SETTINGS_FIELDS} } }`;
const CREATE_STATUS = `mutation OrderOpsCreateStatus($input: CreateCustomStatusInput!) {
  createCustomStatus(input: $input) { ${STATUS_FIELDS} } }`;
const UPDATE_STATUS = `mutation OrderOpsUpdateStatus($id: String!, $input: UpdateCustomStatusInput!) {
  updateCustomStatus(id: $id, input: $input) { ${STATUS_FIELDS} } }`;
const CREATE_REASON = `mutation OrderOpsCreateReason($input: CreateCancelReasonInput!) {
  createCancelReason(input: $input) { ${REASON_FIELDS} } }`;
const UPDATE_REASON = `mutation OrderOpsUpdateReason($id: String!, $input: UpdateCancelReasonInput!) {
  updateCancelReason(id: $id, input: $input) { ${REASON_FIELDS} } }`;
const ARCHIVE_REASON = `mutation OrderOpsArchiveReason($id: String!) { archiveCancelReason(id: $id) { id } }`;
const SEED_REASONS = 'mutation OrderOpsSeedReasons { seedSuggestedCancelReasons { id } }';
const UPDATE_SETTINGS = `mutation OrderOpsUpdateSettings($input: OrderSettingsInput!) {
  updateOrderSettings(input: $input) { ${SETTINGS_FIELDS} } }`;

/** A write sent only while requests go to `scope`'s store. */
export const mutate = async <T = unknown>(
  scope: StoreScope | null,
  document: string,
  variables: object = {},
): Promise<T> =>
  sendForStore(scope?.channelToken ?? null, readRequestToken, () => api.mutate(document, variables) as Promise<T>);

/** The business's custom statuses, both kinds. */
export function useCustomStatuses(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      CUSTOM_STATUSES_QUERY_KEY,
      scope,
      async () =>
        (await api.query<{ readonly customStatuses: readonly CustomStatusDto[] }>(STATUSES_QUERY)).customStatuses,
    ),
  );
}

/** The business's cancel reasons, archived ones included, each with its order count. */
export function useCancelReasons(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      CANCEL_REASONS_QUERY_KEY,
      scope,
      async () =>
        (await api.query<{ readonly cancelReasons: readonly CancelReasonDto[] }>(REASONS_QUERY)).cancelReasons,
    ),
  );
}

/** The business's two order switches. */
export function useOrderSettings(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      ORDER_SETTINGS_QUERY_KEY,
      scope,
      async () => (await api.query<{ readonly orderSettings: OrderSettingsDto }>(SETTINGS_QUERY)).orderSettings,
    ),
  );
}

/** Creates a custom status (active), or saves an existing one's fields when `id` is set; the kind is fixed once made. */
export function saveCustomStatus(scope: StoreScope | null, id: string | null, input: StatusForm): Promise<unknown> {
  if (id === null) return mutate(scope, CREATE_STATUS, { input });
  const { name, description, color } = input;
  return mutate(scope, UPDATE_STATUS, { id, input: { name, description, color } });
}

/** Shows or hides a custom status without deleting it. */
export const setCustomStatusActive = (scope: StoreScope | null, id: string, isActive: boolean): Promise<unknown> =>
  mutate(scope, UPDATE_STATUS, { id, input: { isActive } });

/** Creates a cancel reason, or saves an existing one when `id` is set. */
export const saveCancelReason = (scope: StoreScope | null, id: string | null, input: ReasonForm): Promise<unknown> =>
  id === null ? mutate(scope, CREATE_REASON, { input }) : mutate(scope, UPDATE_REASON, { id, input });

/** Archives a cancel reason: kept on past orders, never chosen again. */
export const archiveCancelReason = (scope: StoreScope | null, id: string): Promise<unknown> =>
  mutate(scope, ARCHIVE_REASON, { id });

/** Adds the seven suggested cancel reasons, once per business. */
export const seedSuggestedReasons = (scope: StoreScope | null): Promise<unknown> => mutate(scope, SEED_REASONS);

/** Saves both order switches (`PUT`-like: the whole row). */
export const saveOrderSettings = (scope: StoreScope | null, input: OrderSettingsDto): Promise<unknown> =>
  mutate(scope, UPDATE_SETTINGS, { input });
