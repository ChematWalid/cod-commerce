import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderActionResultDto, PreConfirmWarningDto } from '../dto';
import { mutate } from '../queries';

const ACTION_FIELDS = 'id status';

const CONFIRM = `mutation OrderOpsConfirm($id: String!) {
  confirmCodOrder(id: $id) { ${ACTION_FIELDS} warnings { checkId message lines } } }`;
const CANCEL = `mutation OrderOpsCancel($id: String!, $input: CancelCodOrderInput) {
  cancelCodOrder(id: $id, input: $input) { ${ACTION_FIELDS} } }`;
const SET_STATUS = `mutation OrderOpsSetStatus($id: String!, $status: String!) {
  setCodOrderStatus(id: $id, status: $status) { ${ACTION_FIELDS} } }`;
const SCHEDULE = `mutation OrderOpsSchedule($id: String!, $scheduleDate: String!) {
  scheduleCodOrder(id: $id, scheduleDate: $scheduleDate) { ${ACTION_FIELDS} } }`;
const TRUST_DEVICE = `mutation OrderOpsTrustDevice($id: String!) { trustCodOrderDevice(id: $id) { ${ACTION_FIELDS} } }`;
const MARK_SPAM = `mutation OrderOpsMarkSpam($id: String!) { markCodOrderSpam(id: $id) { ${ACTION_FIELDS} } }`;
const UNMARK_SPAM = `mutation OrderOpsUnmarkSpam($id: String!) { unmarkCodOrderSpam(id: $id) { ${ACTION_FIELDS} } }`;
const ADD_COMMENT = `mutation OrderOpsAddComment($id: String!, $body: String!) {
  addCodOrderComment(id: $id, body: $body) { id } }`;
const DELETE_COMMENT = `mutation OrderOpsDeleteComment($id: String!, $commentId: String!) {
  deleteCodOrderComment(id: $id, commentId: $commentId) }`;
const EDIT_CONTACT = `mutation OrderOpsEditContact($id: String!, $input: CodOrderContactInput!) {
  editCodOrderContact(id: $id, input: $input) { carrierNotified } }`;
const ADD_DISCOUNT = `mutation OrderOpsAddDiscount($id: String!, $input: CodOrderManualDiscountInput!) {
  addCodOrderDiscount(id: $id, input: $input) { discount { id } } }`;
const REMOVE_DISCOUNT = `mutation OrderOpsRemoveDiscount($id: String!, $discountId: String!, $expectedTotal: Int!) {
  removeCodOrderDiscount(id: $id, discountId: $discountId, expectedTotal: $expectedTotal) { total } }`;
const SET_CUSTOM_FIELDS = `mutation OrderOpsSetCustomFields($id: String!, $values: JSON!) {
  setCodOrderCustomFields(id: $id, values: $values) { missingFields } }`;

const EDIT_ORDER = `mutation OrderOpsEditOrder($id: String!, $input: CodOrderEditInput!) {
  editCodOrder(id: $id, input: $input) { after { total } delta } }`;

type Write = Promise<unknown>;

export const confirmOrder = async (scope: StoreScope | null, id: string): Promise<readonly PreConfirmWarningDto[]> =>
  (await mutate<{ readonly confirmCodOrder: Pick<OrderActionResultDto, 'warnings'> }>(scope, CONFIRM, { id }))
    .confirmCodOrder.warnings;

export const cancelOrder = (
  scope: StoreScope | null,
  id: string,
  input: {
    readonly cancelReasonId: string | null;
    readonly note: string | null;
    readonly neverSentParcelIds?: readonly string[];
  },
): Write => mutate(scope, CANCEL, { id, input });

/** `pending` restores or unschedules; any other text names an active custom order status. */
export const setOrderStatus = (scope: StoreScope | null, id: string, status: string): Write =>
  mutate(scope, SET_STATUS, { id, status });

export const scheduleOrder = (scope: StoreScope | null, id: string, scheduleDate: string): Write =>
  mutate(scope, SCHEDULE, { id, scheduleDate });

export const trustOrderDevice = (scope: StoreScope | null, id: string): Write => mutate(scope, TRUST_DEVICE, { id });

export const markOrderSpam = (scope: StoreScope | null, id: string): Write => mutate(scope, MARK_SPAM, { id });

export const unmarkOrderSpam = (scope: StoreScope | null, id: string): Write => mutate(scope, UNMARK_SPAM, { id });

export const addOrderComment = (scope: StoreScope | null, id: string, body: string): Write =>
  mutate(scope, ADD_COMMENT, { id, body });

export const deleteOrderComment = (scope: StoreScope | null, id: string, commentId: string): Write =>
  mutate(scope, DELETE_COMMENT, { id, commentId });

/** Each of these three carries the total the agent saw; a stale one is refused with the fresh total (D4301). */
export const editOrderContact = (
  scope: StoreScope | null,
  id: string,
  input: {
    readonly name: string;
    readonly phone: string;
    readonly address: string | null;
    readonly expectedTotal: number;
  },
): Write => mutate(scope, EDIT_CONTACT, { id, input });

export const addOrderDiscount = (
  scope: StoreScope | null,
  id: string,
  input: { readonly amount: number; readonly note: string; readonly expectedTotal: number },
): Write => mutate(scope, ADD_DISCOUNT, { id, input });

export const removeOrderDiscount = (
  scope: StoreScope | null,
  id: string,
  discountId: string,
  expectedTotal: number,
): Write => mutate(scope, REMOVE_DISCOUNT, { id, discountId, expectedTotal });

export const setOrderCustomFields = (
  scope: StoreScope | null,
  id: string,
  values: Readonly<Record<string, string | number>>,
): Write => mutate(scope, SET_CUSTOM_FIELDS, { id, values });

/** Applies an edit when the server's re-price still equals `input.expectedTotal` (else it answers the fresh preview). */
export const editOrder = (scope: StoreScope | null, id: string, input: object): Write =>
  mutate(scope, EDIT_ORDER, { id, input });
