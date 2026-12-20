import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  CodOrderFilterInvalidError,
  type CodOrderListFilterContext,
  listFilterOf,
} from '../../domain/cod-order-list-filter';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const ADMINISTRATOR = '12';
const CONTEXT = { now: NOW, administratorId: ADMINISTRATOR };

/** The filter of a query as the URL or API body sends it. */
const filterOf = (input: unknown, context: CodOrderListFilterContext = CONTEXT) =>
  listFilterOf(orderListQuerySchema.parse(input), context);

describe('the order list filter (D4213, D4214)', () => {
  it('filters nothing for an empty query', () => {
    // Arrange, Act
    const filter = filterOf({});

    // Assert
    expect(filter).toEqual({});
  });

  it('reads a tab as its states, and All as no status filter', () => {
    // Arrange, Act
    const toConfirm = filterOf({ tab: 'to-confirm' });
    const all = filterOf({ tab: 'all' });

    // Assert
    expect(toConfirm.statuses).toEqual(['Pending']);
    expect(all.statuses).toBeUndefined();
  });

  it('spells API statuses as every state they cover, partial states included', () => {
    // Arrange, Act
    const filter = filterOf({ statuses: ['dispatched', 'canceled'], excludedStatuses: ['delivered'] });

    // Assert
    expect(filter.statuses).toEqual(['Cancelled', 'PartiallyShipped', 'Shipped']);
    expect(filter.excludedStatuses).toEqual(['PartiallyDelivered', 'Delivered']);
  });

  it('keeps only the named statuses inside the tab, so a disjoint pair matches nothing', () => {
    // Arrange, Act
    const inside = filterOf({ tab: 'to-confirm', statuses: ['pending', 'confirmed'] });
    const disjoint = filterOf({ tab: 'ready', statuses: ['pending'] });

    // Assert
    expect(inside.statuses).toEqual(['Pending']);
    expect(disjoint.statuses).toEqual([]);
  });

  it('reaches a date preset back from the injected clock, and reads a range as [from, to)', () => {
    // Arrange, Act
    const week = filterOf({ datePreset: '7d' });
    const range = filterOf({ from: '2026-11-01T00:00:00Z', to: '2026-11-02T00:00:00+01:00' });

    // Assert
    expect(week.createdFrom).toEqual(new Date('2026-11-28T12:00:00.000Z'));
    expect(week.createdBefore).toBeUndefined();
    expect(range.createdFrom).toEqual(new Date('2026-11-01T00:00:00.000Z'));
    expect(range.createdBefore).toEqual(new Date('2026-11-01T23:00:00.000Z'));
  });

  it('reads the assignee as me, nobody or an administrator id', () => {
    // Arrange, Act
    const me = filterOf({ assignee: 'me' });
    const none = filterOf({ assignee: 'none' });
    const named = filterOf({ assignee: '77' });
    const anonymous = (): unknown => filterOf({ assignee: 'me' }, { now: NOW });

    // Assert
    expect(me.assigneeId).toBe(ADMINISTRATOR);
    expect(none.assigneeId).toBeNull();
    expect(named.assigneeId).toBe('77');
    expect(anonymous).toThrow(CodOrderFilterInvalidError);
  });

  it('pads wilaya codes, normalises the promo code and passes the other fields through', () => {
    // Arrange, Act
    const filter = filterOf(
      {
        wilayaCodes: ['1', '16'],
        promoCode: ' influ10 ',
        duplicates: 'hide',
        customStatusId: '41',
        productId: '5',
        variantId: '6',
        deliveryType: 'stopdesk',
        offerId: '8',
        hasDiscount: false,
        itemCountMin: 2,
        itemCountMax: 3,
        ids: ['71', '72'],
      },
      CONTEXT,
    );

    // Assert
    expect(filter).toEqual({
      wilayaCodes: ['01', '16'],
      promoCode: 'INFLU10',
      isDuplicate: false,
      customStatusId: '41',
      productId: '5',
      variantId: '6',
      deliveryType: 'stopdesk',
      offerId: '8',
      hasDiscount: false,
      itemCountMin: 2,
      itemCountMax: 3,
      ids: ['71', '72'],
    });
    expect(filterOf({ duplicates: 'only' }).isDuplicate).toBe(true);
  });
});
