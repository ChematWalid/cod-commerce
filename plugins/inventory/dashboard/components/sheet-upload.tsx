import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { STOCK_SHEET_MAX_ROWS, type StockSheetPreview } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation } from '@tanstack/react-query';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { previewSheet } from '../api';
import { fileProblemOf, formatOf, SHEET_FILE_ACCEPT } from '../model/sheet-file';
import { Problem } from './atoms';

interface SheetUploadProps {
  readonly scope: StoreScope | null;
  readonly onPreviewed: (preview: StockSheetPreview) => void;
}

function SheetHelp({ id }: { readonly id: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul id={id} className="text-muted-foreground grid list-disc gap-1 ps-5 text-sm">
      <li>{i18n._('inventory.sheet-help-start')}</li>
      <li>{i18n._('inventory.sheet-help-quantity')}</li>
      <li>{i18n._('inventory.sheet-help-low')}</li>
      <li>{i18n._('inventory.sheet-help-numbers')}</li>
      <li>{i18n._('inventory.sheet-help-rows', { max: STOCK_SHEET_MAX_ROWS })}</li>
    </ul>
  );
}

function useUpload({ scope, onPreviewed }: SheetUploadProps) {
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({
    mutationFn: async (chosen: File) => {
      const format = formatOf(chosen);
      if (format === null) throw new Error('The file has no known format');
      return previewSheet(scope, chosen, format);
    },
    networkMode: 'always',
    onSuccess: onPreviewed,
  });
  const choose = (chosen: File | null): void => {
    upload.reset();
    setFile(chosen);
  };
  return { file, choose, upload };
}

interface FileFieldProps {
  readonly helpId: string;
  readonly problemId: string | null;
  readonly isDisabled: boolean;
  readonly onChoose: (file: File | null) => void;
}

function FileField({ helpId, problemId, isDisabled, onChoose }: FileFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._('inventory.sheet-file')}</Label>
      <Input
        id={id}
        type="file"
        className="min-h-11"
        accept={SHEET_FILE_ACCEPT}
        disabled={isDisabled}
        aria-invalid={problemId !== null}
        aria-describedby={`${helpId} ${id}-problem`}
        onChange={(event) => {
          onChoose(event.target.files?.[0] ?? null);
        }}
      />
      <p id={`${id}-problem`} role="alert" className="text-destructive text-sm empty:hidden">
        {problemId === null ? '' : i18n._(problemId)}
      </p>
    </div>
  );
}

export function SheetUpload(props: SheetUploadProps): ReactNode {
  const { i18n } = useLingui();
  const helpId = useId();
  const { file, choose, upload } = useUpload(props);
  const problemId = file === null ? null : fileProblemOf(file);
  return (
    <div className="grid max-w-xl gap-4">
      <SheetHelp id={helpId} />
      <FileField helpId={helpId} problemId={problemId} isDisabled={upload.isPending} onChoose={choose} />
      <Problem error={upload.error} />
      <div>
        <TapButton
          disabled={file === null || problemId !== null || upload.isPending}
          aria-busy={upload.isPending}
          onClick={() => {
            if (file !== null) upload.mutate(file);
          }}
        >
          {i18n._(upload.isPending ? 'inventory.sheet-reading' : 'inventory.sheet-check')}
        </TapButton>
      </div>
    </div>
  );
}
