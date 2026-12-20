import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mergeToastValuesOf } from '../../dashboard/model/row-actions';

/** `@lingui/core` is a dependency of `@lingui/react`, not of this plugin: reach it the way the dashboard does. */
const linguiCore = createRequire(createRequire(import.meta.url).resolve('@lingui/react'))('@lingui/core') as {
  setupI18n: (params: { locale: string; messages: Record<string, Record<string, unknown>> }) => {
    _: (id: string, values: Record<string, string>) => string;
  };
};

const MESSAGE_ID = 'order-ops.row-merged';
const AR_CATALOG = resolve(dirname(fileURLToPath(import.meta.url)), '../../dashboard/i18n/ar.po');

/** The `msgstr` of `id` in the Arabic catalogue as Lingui's compiled tokens: text and `[name]` placeholders. */
function compiledArabicMessage(id: string): (string | string[])[] {
  const entry = new RegExp(`msgid "${id}"\\nmsgstr "([^"\\n]*)"`).exec(readFileSync(AR_CATALOG, 'utf8'));
  if (entry?.[1] === undefined) throw new Error(`no ${id} in the Arabic catalogue`);
  return entry[1]
    .split(/(\{\w+\})/)
    .filter((part) => part !== '')
    .map((part) => (/^\{\w+\}$/.test(part) ? [part.slice(1, -1)] : part));
}

describe('the Arabic merge toast, as it reaches the DOM', () => {
  it('keeps both order numbers and the grouped amount as left-to-right runs', () => {
    const i18n = linguiCore.setupI18n({
      locale: 'ar',
      messages: { ar: { [MESSAGE_ID]: compiledArabicMessage(MESSAGE_ID) } },
    });
    const values = mergeToastValuesOf(
      {
        keptId: '1',
        keptNumber: '#00000005',
        mergedId: '2',
        mergedNumber: '#00000006',
        preview: { after: { total: 10100 } },
      } as never,
      'ar',
    );

    const text = i18n._(MESSAGE_ID, values);

    expect(text).toContain('⁦#00000006⁩');
    expect(text).toContain('⁦#00000005⁩');
    expect(text).toMatch(/⁦10\s100\s?د\.ج⁩/);
  });
});
