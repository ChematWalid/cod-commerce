import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ImportFormat, STOCK_EXPORT_MAX } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { exportStock } from '../api';
import { useWords } from './use-words';

const FILE_NAME = 'stock';

function saveFile(blob: Blob, format: ImportFormat): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${FILE_NAME}.${format}`;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export function useStockExport(scope: StoreScope) {
  const { say, sayError } = useWords();
  return useMutation({
    mutationFn: (format: ImportFormat) => exportStock(scope, format),
    onSuccess: ({ blob, isCut }, format) => {
      saveFile(blob, format);
      if (isCut) toast.warning(say({ id: 'inventory.export-cut', values: { max: STOCK_EXPORT_MAX } }));
    },
    onError: (error) => {
      toast.error(sayError(error));
    },
  });
}
