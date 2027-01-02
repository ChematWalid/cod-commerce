import type { StockSheetUpload } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorWordsOf } from '../../dashboard/model/errors';
import { sendFile } from '../../dashboard/model/send-file';

const UPLOAD = {
  ...{ importId: '5', uploadUrl: 'https://storage.example.test/sheet', method: 'PUT', headers: {} },
} as StockSheetUpload;
const send = () => sendFile(UPLOAD, new Blob(['a']));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sending a stock sheet to the file storage', () => {
  it.each([
    ['gives no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['refuses it', () => Promise.resolve(new Response(null, { status: 403 }))],
  ])('says the file could not be sent when the storage %s', async (_case, answer) => {
    vi.stubGlobal('fetch', answer);

    const failure: unknown = await send().catch((error: unknown) => error);

    expect(errorWordsOf(failure, 'en')).toEqual({ id: 'inventory.error-upload-refused' });
  });

  it('is quiet when the storage takes it', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 200 })));

    await expect(send()).resolves.toBeUndefined();
  });
});
