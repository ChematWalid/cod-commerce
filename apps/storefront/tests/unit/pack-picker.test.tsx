import type { StorefrontLocale } from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PackPicker } from '../../src/client/pack-picker';
import { type PackPicks, positionStatesOf } from '../../src/client/pack-selection';
import { fetchPack } from '../../src/client/pack-store';
import { packFixture } from '../support/storefront-fixtures';

const [CAPS, SHIRT, MUGS] = packFixture().positions;

function html(position: typeof CAPS, picks: PackPicks = {}, locale: StorefrontLocale = 'en'): string {
  const states = positionStatesOf({ positions: position === undefined ? [] : [position] }, picks);
  return renderToStaticMarkup(
    <PackPicker locale={locale} assetBase="https://assets.invalid" states={states} pick={() => undefined} />,
  );
}

describe('the picker of a pack', () => {
  it('asks for one unit with the normal buttons, without − and +', () => {
    const shirt = html(SHIRT, { 1: [{ variantId: '82', quantity: 1 }] });

    expect(shirt).toContain('<legend>Choose \u2068Shirt\u2069</legend>');
    expect(shirt).toContain('aria-pressed="true">M</button>');
    expect(shirt).not.toContain('pack-step');
  });

  it('names the units of a position of more, and says how many are chosen', () => {
    const caps = html(CAPS, { 0: [{ variantId: '71', quantity: 1 }] });

    expect(caps).toContain('<legend>2 × \u2068Cap\u2069</legend>');
    expect(caps).toMatch(/role="status">1 of 2 chosen</);
    expect(caps).toContain('data-pack-open');
    expect(caps).toContain('aria-label="One more: \u2068Blue\u2069"');
    expect(caps).toContain('Red<span class="pack-units"> ×1</span>');
  });

  it('is described by its progress, and open no more once full', () => {
    const caps = html(CAPS, { 0: [{ variantId: '71', quantity: 2 }] });
    const progressId = /<p id="([^"]+)" class="pack-progress"/.exec(caps)?.[1] ?? 'none';

    expect(caps).toContain(`aria-describedby="${progressId}"`);
    expect(caps).toContain('2 of 2 chosen. Use − and + to change.');
    expect(caps).not.toContain('data-pack-open');
  });

  it('keeps a sold-out choice reachable, says why, and marks it as off', () => {
    expect(html(CAPS)).toMatch(
      /aria-pressed="false" aria-disabled="true">Green<span class="option-sold-out"> Sold out<\/span>/,
    );
  });

  it('shows a position with one choice and asks nothing', () => {
    const mugs = html(MUGS);

    expect(mugs).toContain('3 × \u2068Mug\u2069');
    expect(mugs).toContain('Red');
    expect(mugs).not.toMatch(/<button|<fieldset/);
  });

  it.each([
    ['ar', 'تم اختيار 0 من 2'],
    ['fr', '0 sur 2 choisis'],
  ] as const)('speaks the language of the store: %s', (locale, text) => {
    expect(html(CAPS, {}, locale)).toContain(text);
  });
});

describe('the pack read again', () => {
  const answering = (response: Response) => vi.fn<typeof fetch>(() => Promise.resolve(response));

  it('is what the server says now', async () => {
    const fetchImpl = answering(Response.json(packFixture()));

    expect(await fetchPack(fetchImpl, '6001')).toEqual(packFixture());
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/store/pack/6001');
  });

  it('holds nothing once it is no longer sold', async () => {
    expect(await fetchPack(answering(new Response(null, { status: 404 })), '6001')).toEqual({ positions: [] });
  });

  it('fails on any other answer, so the buyer can try again', async () => {
    await expect(fetchPack(answering(new Response(null, { status: 502 })), '6001')).rejects.toThrow('502');
    await expect(fetchPack(answering(Response.json({ positions: 'none' })), '6001')).rejects.toThrow();
  });
});
