import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { PaidFirstCounts } from '@cod/shared';
import { describe, expect, it } from 'vitest';

const ID = 'returns.paid-first';
const { setupI18n } = createRequire(createRequire(__filename).resolve('@lingui/react'))('@lingui/core') as {
  setupI18n: (params: { locale: string; messages: Record<string, Record<string, string>> }) => {
    _: (id: string, values: PaidFirstCounts) => string;
  };
};

function sentenceOf(locale: 'ar' | 'en', counts: PaidFirstCounts): string {
  const po = readFileSync(join(__dirname, `../../dashboard/i18n/${locale}.po`), 'utf8');
  const message = new RegExp(`msgid "${ID}"\\nmsgstr "(.*)"`).exec(po)?.[1] ?? '';
  return setupI18n({ locale, messages: { [locale]: { [ID]: message } } })._(ID, counts);
}

const ONE_OF_EACH = { paidArrived: 1, paidAwaited: 0, refusedArrived: 1, refusedAwaited: 1 };
const PAID_AWAITED = { paidArrived: 1, paidAwaited: 1, refusedArrived: 0, refusedAwaited: 1 };

describe('what the dialog says once staff said the paid one arrived', () => {
  it('says that one of each arrived, of two refused and one paid', () => {
    expect(sentenceOf('en', ONE_OF_EACH)).toBe(
      'Your team said that a paid unit arrived first. 1 paid unit arrived: the buyer is owed a refund for it. 1 unit refused at delivery arrived too, with no refund. 1 refused unit is still awaited.',
    );
    expect(sentenceOf('ar', ONE_OF_EACH)).toBe(
      'قال فريقكم إن المدفوع وصل أولًا. وصلت وحدة مدفوعة واحدة، ويستحق المشتري استرداد ثمنها. ووصلت أيضًا وحدة واحدة رُفضت عند التسليم، بلا استرداد. وحدة مرفوضة واحدة لم تصل بعد.',
    );
  });

  it('says that a paid one is still awaited, of one refused and two paid', () => {
    expect(sentenceOf('en', PAID_AWAITED)).toBe(
      'Your team said that a paid unit arrived first. 1 paid unit arrived: the buyer is owed a refund for it. 1 paid unit is still awaited. 1 refused unit is still awaited.',
    );
    expect(sentenceOf('ar', PAID_AWAITED)).toBe(
      'قال فريقكم إن المدفوع وصل أولًا. وصلت وحدة مدفوعة واحدة، ويستحق المشتري استرداد ثمنها. وحدة مدفوعة واحدة لم تصل بعد. وحدة مرفوضة واحدة لم تصل بعد.',
    );
  });

  it('counts more than one in the plural of each language', () => {
    const many = { paidArrived: 2, paidAwaited: 3, refusedArrived: 0, refusedAwaited: 11 };

    expect(sentenceOf('en', many)).toContain(
      '2 paid units arrived: the buyer is owed a refund for them. 3 paid units are',
    );
    expect(sentenceOf('ar', many)).toMatch(
      /وصلت وحدتان مدفوعتان.*ثمنهما\. \S+ وحدات مدفوعة لم تصل بعد\. \S+ وحدة مرفوضة/,
    );
  });
});
