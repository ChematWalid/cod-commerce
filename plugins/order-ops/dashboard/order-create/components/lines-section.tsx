import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import type { FormBinding } from '../hooks/use-order-form';
import { type LineDraft, mergedLines, type PackChoice, withPackChoice } from '../model/form';
import type { PricingView } from '../model/pricing';
import { LineList } from './line-list';
import { PackContentsDialog } from './pack-contents-dialog';
import { type PickedGoods, ProductPickerDialog } from './product-picker-dialog';
import { Section } from './section';

export interface LinesSectionProps {
  readonly binding: FormBinding;
  readonly scope: StoreScope | null;
  readonly pricing: PricingView;
  readonly linesLocked: boolean;
  readonly linesTitleId?: string;
}

type LinesPatch = Pick<FormBinding, 'form' | 'patch'>;

interface PackToChoose {
  readonly line: LineDraft;
  readonly isNew: boolean;
}

function usePackChoices({ form, patch }: LinesPatch, addButton: RefObject<HTMLButtonElement | null>) {
  const [waiting, setWaiting] = useState<readonly PackToChoose[]>([]);
  const isChosen = useRef(false);
  const [asked] = waiting;
  const next = (): void => {
    setWaiting(([, ...others]) => others);
  };
  return {
    asked,
    choosePacks: (lines: readonly LineDraft[]): void => {
      setWaiting(lines.map((line) => ({ line, isNew: true })));
    },
    changePack: (line: LineDraft): void => {
      isChosen.current = false;
      setWaiting([{ line, isNew: false }]);
    },
    onChoose: (choice: PackChoice): void => {
      if (asked === undefined) return;
      const { line, isNew } = asked;
      isChosen.current = true;
      patch({
        lines: isNew ? mergedLines([...form.lines, { ...line, ...choice }]) : withPackChoice(form.lines, line, choice),
      });
      next();
    },
    onSkip: next,
    finalFocus: (): HTMLElement | true => {
      const isRowStillThere = asked?.isNew === false && !isChosen.current;
      return isRowStillThere ? true : (addButton.current ?? true);
    },
  };
}

interface AskedPackProps {
  readonly scope: LinesSectionProps['scope'];
  readonly packs: ReturnType<typeof usePackChoices>;
}

function AskedPack({ scope, packs }: AskedPackProps): ReactNode {
  if (packs.asked === undefined) return null;
  const { line } = packs.asked;
  return (
    <PackContentsDialog
      key={line.variantId}
      scope={scope}
      line={line}
      finalFocus={packs.finalFocus}
      onChoose={packs.onChoose}
      onClose={packs.onSkip}
    />
  );
}

export function LinesSection(props: LinesSectionProps): ReactNode {
  const { binding, scope, pricing, linesLocked, linesTitleId = 'order-ops.form-lines-title' } = props;
  const [isPicking, setPicking] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const packs = usePackChoices(binding, addButton);
  const add = ({ lines, packs: picked }: PickedGoods): void => {
    binding.patch({ lines: mergedLines([...binding.form.lines, ...lines]) });
    packs.choosePacks(picked);
  };
  return (
    <Section titleId={linesTitleId}>
      <LineList
        addButton={addButton}
        lines={binding.form.lines}
        problems={pricing.problems}
        lineTotals={pricing.lineTotals}
        locked={linesLocked || scope === null}
        onChange={(lines) => {
          binding.patch({ lines });
        }}
        onAdd={() => {
          setPicking(true);
        }}
        onChoosePack={packs.changePack}
      />
      {isPicking && (
        <ProductPickerDialog
          scope={scope}
          onAdd={add}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
      <AskedPack scope={scope} packs={packs} />
    </Section>
  );
}
