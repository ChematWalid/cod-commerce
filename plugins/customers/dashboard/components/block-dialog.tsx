import type { CustomerBlockBody, CustomerBlockView, SpamBlockReason } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { BLOCK_DIALOG_TEST_ID, BLOCK_RESULT_TEST_ID, CHECKBOX_TARGET } from '../constants';
import {
  BLOCK_REASONS,
  type BlockDialogModel,
  type BlockDialogWording,
  blockResultOf,
  blockWordingOf,
} from '../model/block-dialog';
import { cancelRequestOf, NO_CHOICE } from '../model/block-cancel';
import { REASON_LABEL_IDS } from '../model/view';
import { BlockCancelFields } from './block-cancel-fields';

export interface BlockDialogProps extends BlockDialogModel {
  /** The customer's name as shown, or their phone. */
  readonly name: string;
  readonly open: boolean;
  readonly pending: boolean;
  /** The answer of the block just made; the dialog then shows the summary instead of the form. */
  readonly result: CustomerBlockView | null;
  readonly onConfirm: (body: CustomerBlockBody) => void;
  /** Blocks again with the same reasons to cancel the orders the inline cap left (`result.remaining`). */
  readonly onCancelRest: () => void;
  readonly onClose: () => void;
}

const FAILURE_LINES: ReadonlySet<string> = new Set(['customers.result-failed', 'customers.result-in-doubt']);

/** What the block did: blocked, then how the unshipped orders fared; a failure is said, never hidden. */
function BlockResult({ result }: { readonly result: CustomerBlockView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul data-testid={BLOCK_RESULT_TEST_ID} role="status" className="grid gap-1 text-sm">
      {blockResultOf(result).map((line) => (
        <li key={line.id} className={FAILURE_LINES.has(line.id) ? 'text-destructive' : undefined}>
          {i18n._(line.id, line.values)}
        </li>
      ))}
    </ul>
  );
}

/** The reason select, from spam's own list of reasons. */
function ReasonSelect(props: {
  readonly reason: SpamBlockReason;
  readonly onReason: (reason: SpamBlockReason) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('customers.block-reason')}</Label>
      <Select
        value={props.reason}
        onValueChange={(next) => {
          const picked = BLOCK_REASONS.find((reason) => reason === next);
          if (picked !== undefined) props.onReason(picked);
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>{i18n._(REASON_LABEL_IDS[props.reason])}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {BLOCK_REASONS.map((value) => (
            <SelectItem key={value} value={value}>
              {i18n._(REASON_LABEL_IDS[value])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** "Also cancel the order that hasn't shipped yet", counted by what the caller may cancel. */
function CancelBox(props: {
  readonly box: NonNullable<BlockDialogWording['cancelBox']>;
  readonly checked: boolean;
  readonly onChecked: (checked: boolean) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <Checkbox id={id} className={CHECKBOX_TARGET} checked={props.checked} onCheckedChange={props.onChecked} />
      <Label htmlFor={id} className="min-h-6 font-normal">
        {i18n._(props.box.id, props.box.values)}
      </Label>
    </div>
  );
}

/** Close, and the block itself, held back while the cancels still lack a reason or note. */
function FormButtons(props: {
  readonly pending: boolean;
  readonly ready: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <DialogFooter>
      <Button variant="outline" onClick={props.onClose}>
        {i18n._('customers.cancel')}
      </Button>
      <Button
        variant="destructive"
        disabled={props.pending || !props.ready}
        aria-busy={props.pending}
        onClick={props.onConfirm}
      >
        {i18n._('customers.block-confirm')}
      </Button>
    </DialogFooter>
  );
}

/** The refusal wording as the description, the reason, the cancel box when it applies, and the two buttons. */
function BlockForm(props: BlockDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [reason, setReason] = useState<SpamBlockReason>(BLOCK_REASONS[0] ?? 'other');
  const [cancel, setCancel] = useState(false);
  const [choice, setChoice] = useState(NO_CHOICE);
  const request = cancel ? cancelRequestOf(props, choice) : {};
  const wording = blockWordingOf(props, props.name, cancel);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{i18n._(wording.titleId, { name: props.name })}</DialogTitle>
        <DialogDescription>{i18n._(wording.bodyId, wording.bodyValues)}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <ReasonSelect reason={reason} onReason={setReason} />
        {wording.cancelBox !== null && <CancelBox box={wording.cancelBox} checked={cancel} onChecked={setCancel} />}
        {cancel && <BlockCancelFields model={props} choice={choice} onChoice={setChoice} />}
      </div>
      <FormButtons
        pending={props.pending}
        ready={request !== null}
        onClose={props.onClose}
        onConfirm={() => {
          if (request !== null) props.onConfirm({ reason, alsoCancelUnshipped: cancel, ...request });
        }}
      />
    </>
  );
}

/** "Block customer": refuses new orders from the number on every store; the orders already placed stay (D4705). */
export function BlockDialog(props: BlockDialogProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <DialogContent data-testid={BLOCK_DIALOG_TEST_ID}>
        {props.result === null ? (
          <BlockForm {...props} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{i18n._('customers.block-done-title', { name: props.name })}</DialogTitle>
              <DialogDescription className="sr-only">
                {i18n._('customers.block-done-title', { name: props.name })}
              </DialogDescription>
            </DialogHeader>
            <BlockResult result={props.result} />
            <DialogFooter>
              {props.result.remaining > 0 && (
                <Button
                  variant="destructive"
                  disabled={props.pending}
                  aria-busy={props.pending}
                  onClick={props.onCancelRest}
                >
                  {i18n._('customers.cancel-rest')}
                </Button>
              )}
              <Button onClick={props.onClose}>{i18n._('customers.close')}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
