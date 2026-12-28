import type { StorefrontLocale } from '@cod/shared';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PackPicker } from '../../src/client/pack-picker';
import { type PackPicks, positionStatesOf } from '../../src/client/pack-selection';
import { ConfirmOrder } from '../../src/checkout/confirm-order';
import { fetchPack, forgetPacks, packLoadOf, reloadPack } from '../../src/client/pack-store';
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
    expect(shirt).not.toMatch(/pack-progress|role="status"|aria-describedby/);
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
    ['fr', '0 sur 2 choisi<'],
  ] as const)('speaks the language of the store: %s', (locale, text) => {
    expect(html(CAPS, {}, locale)).toContain(text);
  });
});

describe('the confirm button', () => {
  const confirm = (isPackChanged: boolean) =>
    renderToStaticMarkup(<ConfirmOrder locale="en" label="Confirm" isBusy={false} isPackChanged={isPackChanged} />);

  it('says right above it that the pack has changed, and is described by it', () => {
    const noticeId = /<p id="([^"]+)" class="checkout-notice">This pack has changed/.exec(confirm(true))?.[1] ?? 'none';

    expect(confirm(true)).toContain(`aria-describedby="${noticeId}"`);
  });

  it('says nothing while the pack is the one the page showed', () => {
    expect(confirm(false)).toBe('<button type="submit" class="button" aria-busy="false">Confirm</button>');
  });
});

describe('the packs this page read again', () => {
  const answers: ((response: Response) => void)[] = [];
  const answer = async (index: number, pack: object): Promise<void> => {
    answers[index]?.(Response.json(pack));
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  beforeEach(() => {
    answers.length = 0;
    vi.stubGlobal('window', { fetch: () => new Promise<Response>((resolve) => answers.push(resolve)) });
  });

  afterEach(() => {
    forgetPacks(['6001']);
    vi.unstubAllGlobals();
  });

  it('are forgotten when another page opens, an answer still on its way included', async () => {
    reloadPack('6001');
    await answer(0, packFixture());
    const read = packLoadOf('6001');
    reloadPack('6001');

    forgetPacks(['6001']);
    await answer(1, packFixture());

    expect(read).toEqual({ status: 'ready', pack: packFixture() });
    expect(packLoadOf('6001')).toBeUndefined();
  });

  it('keep the answer to the latest read, whichever comes last', async () => {
    reloadPack('6001');
    reloadPack('6001');

    await answer(1, packFixture());
    await answer(0, { positions: [] });

    expect(packLoadOf('6001')?.pack).toEqual(packFixture());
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
