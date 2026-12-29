import type { StockSheetUpload } from '@cod/shared';

export class UploadRefusedError extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(`The file storage did not take the file: ${reason}`, options);
    this.name = 'UploadRefusedError';
  }
}

export async function sendFile({ uploadUrl, method, headers }: StockSheetUpload, file: Blob): Promise<void> {
  const response = await fetch(uploadUrl, { method, headers, body: file }).catch((cause: unknown) => {
    throw new UploadRefusedError('no answer', { cause });
  });
  if (!response.ok) throw new UploadRefusedError(String(response.status));
}
