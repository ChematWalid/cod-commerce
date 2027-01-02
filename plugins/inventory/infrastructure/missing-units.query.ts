import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { type MissingKind, NO_CARRIER_ACCOUNT, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { MissingFilter, MissingRow, MissingTotal, MissingUnits } from '../domain/ports/missing-list.port';
import type { EntryPosition, PageWindow } from '../domain/ports/stock-reads.port';
import { GoodsBackEntity } from './goods-back.entity';
import { MISSING_GOODS_OF, stillOpenSql } from './missing-goods.sql';
import { nameSql } from './names.sql';
import { contextOf } from './scope-context';

type StoredIds = Record<'variantId' | 'productId', number>;
type RawMissingRow = Omit<MissingRow, keyof StoredIds> & StoredIds;
type RawTotal = Record<keyof MissingTotal, string | null>;
type Matching = SelectQueryBuilder<GoodsBackEntity>;

const UNITS_SQL = {
  missing: 'goods."missingQty"',
  'written-off': 'goods."writtenOffQty"',
} as const satisfies Record<MissingKind, string>;

const COLUMNS = {
  id: 'goods.id',
  storeId: 'goods."storeId"',
  variantId: 'goods."variantId"',
  codOrderId: 'goods."codOrderId"',
  returnId: 'goods."returnId"',
  since: 'goods."missingSince"',
  productId: 'variant."productId"',
  sku: 'variant.sku',
  title: nameSql('product_translation', 'variant."productId"'),
  name: nameSql('product_variant_translation', 'variant.id'),
  unitCost: 'sent."unitCost"',
  orderNumber: 'ordered."orderNumber"',
  parcelId: 'parcel.id',
  trackingNumber: 'parcel."trackingNumber"',
  carrierAccountId: 'account.id',
  carrierAccountName: 'account.name',
} as const satisfies Record<Exclude<keyof MissingRow, 'units'>, string>;

@Injectable()
export class MissingUnitsQuery implements MissingUnits {
  private readonly goods: TenantRepository<GoodsBackEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.goods = repositories.for(GoodsBackEntity);
  }

  async longestFirst(
    scope: TenantScope,
    { carrierAccountId, ...filter }: Parameters<MissingUnits['longestFirst']>[1],
    window: PageWindow<EntryPosition>,
  ): Promise<readonly MissingRow[]> {
    const select = this.matching(scope, filter)
      .innerJoin('product_variant', 'variant', 'variant.id = goods."variantId"')
      .setParameter('language', contextOf(scope).channel.defaultLanguageCode)
      .select(UNITS_SQL[filter.kind], 'units');
    for (const [column, sql] of Object.entries(COLUMNS)) select.addSelect(sql, column);
    if (carrierAccountId === NO_CARRIER_ACCOUNT) select.andWhere('account.id IS NULL');
    else if (carrierAccountId !== undefined) select.andWhere('account.id = :carrierAccountId', { carrierAccountId });
    const rows = await within(select, window).getRawMany<RawMissingRow>();
    const found = rows.map((row) => ({
      ...row,
      variantId: String(row.variantId),
      productId: String(row.productId),
    }));
    return window.before === undefined ? found : found.reverse();
  }

  async totalsOf(scope: TenantScope, filter: MissingFilter): Promise<readonly MissingTotal[]> {
    const units = UNITS_SQL[filter.kind];
    const totals = await this.matching(scope, filter)
      .select('account.id', 'carrierAccountId')
      .addSelect('account.name', 'carrierAccountName')
      .addSelect(`SUM(${units})`, 'units')
      .addSelect(`SUM(${units}::bigint * COALESCE(sent."unitCost", 0))`, 'value')
      .addSelect(`COALESCE(SUM(${units}) FILTER (WHERE sent."unitCost" IS NULL), 0)`, 'unitsWithoutPrice')
      .groupBy('account.id')
      .addGroupBy('account.name')
      .orderBy(`SUM(${units})`, 'DESC')
      .addOrderBy('account.id', 'ASC')
      .getRawMany<RawTotal>();
    return totals.map(({ carrierAccountId, carrierAccountName, ...total }) => ({
      ...{ carrierAccountId, carrierAccountName },
      units: Number(total.units),
      value: BigInt(total.value ?? 0),
      unitsWithoutPrice: Number(total.unitsWithoutPrice),
    }));
  }

  private matching(scope: TenantScope, { storeIds, kind }: MissingFilter): Matching {
    const { ordered, sent, heard } = MISSING_GOODS_OF;
    return tenantQuery(scope, this.goods, 'goods')
      .innerJoin(ordered.table, 'ordered', ordered.on)
      .innerJoin(sent.table, 'sent', sent.on)
      .innerJoin(heard.table, 'heard', heard.on)
      .leftJoin('parcel', 'parcel', 'parcel.id = heard."parcelId" AND parcel."businessId" = goods."businessId"')
      .leftJoin(
        'carrier_account',
        'account',
        'account.id = parcel."carrierAccountId" AND account."businessId" = goods."businessId"',
      )
      .andWhere('goods."storeId" = ANY(:storeIds)', { storeIds: [...storeIds] })
      .andWhere(stillOpenSql(UNITS_SQL[kind]));
  }
}

function within(select: Matching, { after, before, limit }: PageWindow<EntryPosition>): Matching {
  const [direction, beyond] = before === undefined ? (['ASC', '>'] as const) : (['DESC', '<'] as const);
  const position = after ?? before;
  select.orderBy('goods."missingSince"', direction).addOrderBy('goods.id', direction).limit(limit);
  if (position === undefined) return select;
  return select.andWhere(
    `(goods."missingSince", goods.id) ${beyond} (CAST(:positionAt AS timestamptz), CAST(:positionId AS bigint))`,
    { positionAt: position.recordedAt, positionId: position.id },
  );
}
