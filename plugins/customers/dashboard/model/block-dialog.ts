import type { BlockCancelPolicy, CustomerBlockView, CustomerDetailView, SpamBlockReason } from '@cod/shared';
import { isolateName, SPAM_BLOCK_REASONS } from '@cod/shared';

/** What the block dialog is asked: the customer's counts as the API gave them, and the merchant's choices. */
export interface BlockDialogModel extends BlockCancelPolicy {
  /** The N of "the N orders already placed stay as they are". */
  readonly ordersPlaced: number;
  /** How many of the unshipped orders the caller may cancel; the checkbox is offered only above zero. */
  readonly cancellable: number;
}

/** The dialog's model from the detail's `block` counts; nothing to cancel before they are known. */
export function blockModelOf(block: CustomerDetailView['block'] | undefined): BlockDialogModel {
  return block ?? { ordersPlaced: 0, cancellable: 0, reasonRequired: false, cancelReasons: [] };
}

/** The dialog's wording: catalogue ids and their values, so a test can pin the exact text per language. */
export interface BlockDialogWording {
  readonly titleId: string;
  readonly bodyId: string;
  readonly bodyValues: { readonly name: string; readonly count: number; readonly rest?: number };
  readonly cancelBox: { readonly id: string; readonly values: { readonly count: number } } | null;
}

/**
 * The refusal wording and, when the caller may cancel any unshipped order, the "also cancel" checkbox. While it is
 * ticked the sentence says what gets cancelled, and how many orders beyond the caller's reach stay.
 */
export function blockWordingOf(model: BlockDialogModel, name: string, cancel: boolean): BlockDialogWording {
  return {
    titleId: 'customers.block-title',
    bodyId: cancel ? 'customers.block-body-cancel' : 'customers.block-body',
    bodyValues: cancel
      ? { name, count: model.cancellable, rest: model.ordersPlaced - model.cancellable }
      : { name, count: model.ordersPlaced },
    cancelBox:
      model.cancellable > 0 ? { id: 'customers.block-cancel-box', values: { count: model.cancellable } } : null,
  };
}

/** The unblock confirmation's wording (the shell's confirm dialog): one click lifts a ban on every store. */
export const UNBLOCK_MESSAGE_IDS = {
  title: 'customers.unblock-title',
  body: 'customers.unblock-body',
  cancel: 'customers.cancel',
  confirm: 'customers.unblock-confirm',
} as const;

/** The reasons in the select, from spam's own list (data), each with its label id. */
export const BLOCK_REASONS: readonly SpamBlockReason[] = SPAM_BLOCK_REASONS;

/** The result line's parts: only the counts that are not zero are said. */
export interface BlockResultLine {
  readonly id: string;
  readonly values: { readonly count: number; readonly numbers?: string };
}

/**
 * What the result summary says after a block: always that it is blocked, then cancelled, skipped and failed counts,
 * and the orders the inline cap left for "Cancel the rest" (D4720).
 */
export function blockResultOf(result: CustomerBlockView): readonly BlockResultLine[] {
  const lines: BlockResultLine[] = [
    { id: result.created ? 'customers.result-blocked' : 'customers.result-already-blocked', values: { count: 0 } },
  ];
  if (result.cancelled > 0) lines.push({ id: 'customers.result-cancelled', values: { count: result.cancelled } });
  if (result.skipped > 0) lines.push({ id: 'customers.result-skipped', values: { count: result.skipped } });
  const failed = result.failed - result.inDoubt;
  if (failed > 0) lines.push({ id: 'customers.result-failed', values: { count: failed } });
  if (result.inDoubt > 0) lines.push({ id: 'customers.result-in-doubt', values: { count: result.inDoubt } });
  if (result.madeForParcels.length > 0) {
    const numbers = result.madeForParcels.map(isolateName).join(', ');
    lines.push({ id: 'customers.result-made-for-parcels', values: { count: result.madeForParcels.length, numbers } });
  }
  if (result.remaining > 0) lines.push({ id: 'customers.result-remaining', values: { count: result.remaining } });
  return lines;
}
