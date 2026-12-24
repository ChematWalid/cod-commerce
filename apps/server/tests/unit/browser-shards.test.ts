import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { splitByTime } from '../browser/time-sharding';

const files = readdirSync(join(__dirname, '../browser')).filter((name) => name.endsWith('.browser.test.ts'));

describe('the browser shards', () => {
  it('put every test file, a new one too, in exactly one part', () => {
    const all = [...files, 'brand-new.browser.test.ts'];

    expect(splitByTime(all, 5).flat().sort()).toEqual([...all].sort());
  });

  it('give the longest files to different parts', () => {
    const longest = ['dashboard-rtl', 'shell-appearance', 'shell-nav'].map((name) => `${name}.browser.test.ts`);

    expect(splitByTime(files, 5).filter((part) => part.some((name) => longest.includes(name)))).toHaveLength(3);
  });
});
