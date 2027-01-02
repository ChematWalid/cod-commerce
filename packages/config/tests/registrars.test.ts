import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pluginSources } from '../architecture/handler-permissions';
import { unservedRegistrars } from '../architecture/registrars';

const repoRoot = resolve(__dirname, '../../..');

const STILL_OPEN: Readonly<Record<string, string>> = {
  OFFER_APP_TYPE_REGISTRAR: 'apps bring their own offer types in P9',
  ORDER_ADDON_TARGET_REGISTRAR: 'https://github.com/ChematWalid/cod-commerce/issues/948',
};

const TOKEN = { path: 'plugins/offers/application/tokens.ts', text: "export const A_REGISTRAR = Symbol('A');" };
const taker = (text: string, plugin = 'orders') => ({ path: `plugins/${plugin}/infrastructure/source.ts`, text });
const INJECTS = 'constructor(@Inject(A_REGISTRAR) private readonly registrar: ARegistrar) {}';

describe('registrar tokens', () => {
  it('each have another plugin that registers on them, but for the ones known to be open', () => {
    const sources = pluginSources(repoRoot);

    expect(sources.some(({ text }) => text.includes('export const OFFER_PERFORMANCE_SOURCE_REGISTRAR'))).toBe(true);
    expect(unservedRegistrars(sources)).toEqual(Object.keys(STILL_OPEN));
  });

  it.each([
    ['a class that injects it', taker(`class S { ${INJECTS} onBoot() { this.registrar.register(this); } }`)],
    ['a factory that injects it', taker('useFactory: (r) => r.register(source), inject: [Other, A_REGISTRAR]')],
  ])('are served by %s and registers', (_who, source) => {
    expect(unservedRegistrars([TOKEN, source])).toEqual([]);
  });

  it.each([
    ['nobody', []],
    ['a class that injects it and never registers', [taker(`class S { ${INJECTS} }`)]],
    ['a class that registers on something else', [taker(`class S { ${INJECTS} on() { this.other.register(this); } }`)]],
    ['a file that only names it', [taker("import { A_REGISTRAR } from 'x'; this.registrar.register(this);")]],
    ['its own plugin alone', [taker(`class S { ${INJECTS} on() { this.registrar.register(this); } }`, 'offers')]],
  ])('are not served by %s', (_who, sources) => {
    expect(unservedRegistrars([TOKEN, ...sources])).toEqual(['A_REGISTRAR']);
  });
});
