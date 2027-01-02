import { calculateStudy, type StudyBody, type StudyView } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { copyOf, createOf, saveNew } from '../../dashboard/model/new-study';
import { INPUTS } from '../fakes/studies-world';

const LAMP: StudyBody = { name: 'Lamp', inputs: INPUTS };
const DEARER: StudyBody = { name: 'Lamp', inputs: { ...INPUTS, salePrice: 4500 } };
const keys = () => {
  let last = 0;
  return () => `key-${String((last += 1))}`;
};
const viewOf = (body: StudyBody): StudyView => ({
  ...body,
  id: '7',
  outputs: calculateStudy(body.inputs),
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
});
const server = (stored: StudyBody) => ({
  create: vi.fn(() => Promise.resolve(viewOf(stored))),
  update: vi.fn((_id: string, body: StudyBody) => Promise.resolve(viewOf(body))),
});

describe('saving a new study', () => {
  it('sends the first request again, key and body, when the unanswered save is repeated', () => {
    const newKey = keys();
    const first = createOf(null, LAMP, newKey);

    const again = createOf(first, DEARER, newKey);

    expect(again).toEqual({ kind: 'create', key: 'key-1', first: LAMP, body: DEARER });
  });

  it('is one request when nothing changed since', async () => {
    const api = server(LAMP);

    const saved = await saveNew({ kind: 'create', key: 'key-1', first: LAMP, body: { ...LAMP } }, api);

    expect(saved).toEqual(viewOf(LAMP));
    expect(api.create).toHaveBeenCalledExactlyOnceWith(LAMP, 'key-1');
    expect(api.update).not.toHaveBeenCalled();
  });

  it('puts the values typed since on the study the first request saved', async () => {
    const api = server(LAMP);

    const saved = await saveNew({ kind: 'create', key: 'key-1', first: LAMP, body: DEARER }, api);

    expect(api.create).toHaveBeenCalledExactlyOnceWith(LAMP, 'key-1');
    expect(api.update).toHaveBeenCalledExactlyOnceWith('7', DEARER);
    expect(saved).toEqual(viewOf(DEARER));
  });

  it('restores the first values when an unanswered correction had replaced them', async () => {
    const api = server(DEARER);

    await saveNew({ kind: 'create', key: 'key-1', first: LAMP, body: LAMP }, api);

    expect(api.update).toHaveBeenCalledExactlyOnceWith('7', LAMP);
  });
});

describe('copying a study', () => {
  it('keeps the key while the same copy is asked again, and takes a new one for another', () => {
    const newKey = keys();
    const first = copyOf(null, '1', 'Copy', newKey);

    expect(copyOf(first, '1', 'Copy', newKey)).toBe(first);
    expect(copyOf(first, '2', 'Copy', newKey).key).toBe('key-2');
    expect(copyOf(createOf(null, LAMP, newKey), '1', 'Copy', newKey).key).toBe('key-4');
  });
});
