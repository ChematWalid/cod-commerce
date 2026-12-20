import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STATUS_COLORS, STATUS_DESCRIPTION_MAX_LENGTH, STATUS_NAME_MAX_LENGTH } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_MESSAGE_IDS } from '../../dashboard/i18n/dynamic-ids';
import { SHOWN_ERROR_CODES, errorMessageIdOf, GENERIC_ERROR_MESSAGE_ID } from '../../dashboard/model/api-error';
import { COLOR_LABEL_IDS, COLOR_SWATCH_CLASSES, statusColorOf } from '../../dashboard/model/colors';
import {
  editorOf,
  NEW_REASON_FORM,
  NEW_STATUS_FORM,
  reasonFormErrors,
  reasonFormOf,
  statusFormErrors,
  statusFormOf,
} from '../../dashboard/model/forms';
import { canSeedSuggested } from '../../dashboard/model/reasons';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';

const STATUS_ROW = {
  id: '1',
  kind: 'label',
  name: 'No answer x2',
  description: 'Called twice',
  color: 'teal',
  isActive: false,
};
const REASON_ROW = {
  id: '2',
  name: 'Fake',
  color: 'red',
  askForNote: true,
  archived: false,
  sortOrder: 0,
  orderCount: 3,
};

describe('status colour map', () => {
  it('gives every one of the nine colour names a theme token class and a label', () => {
    // Arrange
    const names = [...STATUS_COLORS].sort();

    // Act
    const swatched = Object.keys(COLOR_SWATCH_CLASSES).sort();
    const labelled = Object.keys(COLOR_LABEL_IDS).sort();

    // Assert
    expect(swatched).toEqual(names);
    expect(labelled).toEqual(names);
  });

  it('maps to token utilities only, never a palette shade or a literal', () => {
    // Arrange
    const palette = /-(?:\d{2,3}|white|black)$|#|\[/;

    // Act
    const literal = Object.values(COLOR_SWATCH_CLASSES).filter((className) => palette.test(className));

    // Assert
    expect(literal).toEqual([]);
  });

  it('reads an unknown stored colour as gray rather than painting nothing', () => {
    // Act
    const colors = ['blue', 'magenta', ''].map(statusColorOf);

    // Assert
    expect(colors).toEqual(['blue', 'gray', 'gray']);
  });
});

describe('status and reason forms', () => {
  it('starts a new custom status as an active order status in gray', () => {
    // Assert
    expect(NEW_STATUS_FORM).toEqual({ name: '', description: '', color: 'gray', kind: 'order' });
  });

  it('copies an edited status, with an unknown kind read as order', () => {
    // Act
    const label = statusFormOf(STATUS_ROW);
    const unknown = statusFormOf({ ...STATUS_ROW, kind: 'other' });

    // Assert
    expect(label).toEqual({ name: 'No answer x2', description: 'Called twice', color: 'teal', kind: 'label' });
    expect(unknown.kind).toBe('order');
  });

  it('refuses a blank or too long name and a too long description, nothing else', () => {
    // Arrange
    const long = 'x'.repeat(STATUS_NAME_MAX_LENGTH + 1);
    const longDescription = 'x'.repeat(STATUS_DESCRIPTION_MAX_LENGTH + 1);

    // Act
    const blank = statusFormErrors({ ...NEW_STATUS_FORM, name: '   ' });
    const tooLong = statusFormErrors({ ...NEW_STATUS_FORM, name: long, description: longDescription });
    const fine = statusFormErrors({ ...NEW_STATUS_FORM, name: ` ${'x'.repeat(STATUS_NAME_MAX_LENGTH)} ` });

    // Assert
    expect([...blank]).toEqual(['name']);
    expect([...tooLong]).toEqual(['name', 'description']);
    expect([...fine]).toEqual([]);
  });

  it('copies an edited reason and checks only its name', () => {
    // Act
    const form = reasonFormOf(REASON_ROW);
    const blank = reasonFormErrors({ ...NEW_REASON_FORM, name: '' });

    // Assert
    expect(form).toEqual({ name: 'Fake', color: 'red', askForNote: true });
    expect(NEW_REASON_FORM).toEqual({ name: '', color: 'gray', askForNote: false });
    expect([...blank]).toEqual(['name']);
  });
});

describe('dialog state', () => {
  it('is closed with no target, a blank create for new and the row copied for an edit', () => {
    // Act
    const closed = editorOf(null, NEW_REASON_FORM, reasonFormOf);
    const create = editorOf('new', NEW_REASON_FORM, reasonFormOf);
    const edit = editorOf(REASON_ROW, NEW_REASON_FORM, reasonFormOf);

    // Assert
    expect(closed).toBeNull();
    expect(create).toEqual({ mode: 'create', id: null, form: NEW_REASON_FORM });
    expect(edit).toEqual({ mode: 'edit', id: '2', form: { name: 'Fake', color: 'red', askForNote: true } });
  });
});

describe('suggested reasons', () => {
  it('are offered only while the business has no reason at all, archived ones included', () => {
    // Act
    const offered = [[], [REASON_ROW], [{ ...REASON_ROW, archived: true }]].map(canSeedSuggested);

    // Assert
    expect(offered).toEqual([true, false, false]);
  });
});

describe('dashboard catalogues', () => {
  const entriesOf = (locale: string): Map<string, string> => {
    const text = readFileSync(join(__dirname, `../../dashboard/i18n/${locale}.po`), 'utf8');
    return new Map(
      [...text.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)].map(([, id = '', message = '']) => [id, message]),
    );
  };

  it('hold the same ids in Arabic and English, none of them empty', () => {
    // Act
    const en = entriesOf('en');
    const ar = entriesOf('ar');

    // Assert
    expect([...ar.keys()]).toEqual([...en.keys()]);
    expect([...en.values(), ...ar.values()].filter((message) => message.trim() === '')).toEqual([]);
  });

  it('name every colour, in both languages', () => {
    // Act
    const missing = ['en', 'ar'].flatMap((locale) => {
      const entries = entriesOf(locale);
      return Object.values(COLOR_LABEL_IDS).filter((id) => !entries.has(id));
    });

    // Assert
    expect(missing).toEqual([]);
  });
});

describe('API errors', () => {
  it('shows only codes order-ops really answers with', () => {
    // Arrange
    const known = new Set<string>(Object.values(ORDER_OPS_ERROR_CODES));

    // Act
    const unknown = SHOWN_ERROR_CODES.filter((code) => !known.has(code));

    // Assert
    expect(unknown).toEqual([]);
  });

  it('names a shown code by itself, forbidden by its own id, anything else generically', () => {
    // Arrange
    const taken = { extensions: { code: ORDER_OPS_ERROR_CODES.NAME_TAKEN } };
    const forbidden = { extensions: { code: 'FORBIDDEN' } };

    // Act
    const ids = [taken, forbidden, new Error('network'), { extensions: { code: 'OTHER' } }].map(errorMessageIdOf);

    // Assert
    expect(ids).toEqual([
      ORDER_OPS_ERROR_CODES.NAME_TAKEN,
      'order-ops.error-forbidden',
      GENERIC_ERROR_MESSAGE_ID,
      GENERIC_ERROR_MESSAGE_ID,
    ]);
  });

  it('registers every shown code as a catalogue id the scan cannot see', () => {
    // Assert
    expect(DYNAMIC_MESSAGE_IDS).toEqual(expect.arrayContaining([...SHOWN_ERROR_CODES]));
  });
});
