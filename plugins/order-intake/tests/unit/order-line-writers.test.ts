import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../../..');
/** Tests seed rows and migrations move tables; everything else is a production path. */
const NOT_PRODUCTION = /(^|\/)(tests|dist|node_modules|migrations|dashboard)\//;
const WRITES = 'insert|insertAbsent|update|delete|upsert|save|remove|softDelete';

interface Written {
  readonly entity: string;
  readonly table: string;
}

const LINES: Written = { entity: 'CodOrderItemEntity', table: 'cod_order_item' };
const COMPONENTS: Written = { entity: 'CodOrderItemComponentEntity', table: 'cod_order_item_component' };

/** The writes of `table` in `source`: through a repository bound to its entity, or in SQL. */
function writesOf({ entity, table }: Written, source: string): string[] {
  const bound = [...source.matchAll(new RegExp(`(?:this\\.)?(\\w+)\\s*[:=][^;\\n]*\\(${entity}\\)`, 'g'))].map(
    ([, name]) => name,
  );
  const names = [...new Set(bound)].join('|');
  const calls = names === '' ? [] : [...source.matchAll(new RegExp(`\\b(?:${names})\\s*\\.(${WRITES})\\(`, 'g'))];
  const chained = [...source.matchAll(new RegExp(`\\(${entity}\\)\\s*\\.(${WRITES})\\(`, 'g'))];
  const managed = [...source.matchAll(new RegExp(`\\b(${WRITES}|into)\\(\\s*${entity}\\b`, 'g'))];
  const removed = [...source.matchAll(new RegExp(`\\bdelete\\(\\)\\s*\\.(from)\\(\\s*${entity}\\b`, 'g'))];
  const sql = [...source.matchAll(new RegExp(`(INSERT INTO|UPDATE|DELETE FROM)\\s+"?${table}\\b`, 'gi'))];
  return [...calls, ...chained, ...managed, ...removed, ...sql].map(([, write = '']) => write.toLowerCase());
}

function productionWritersOf(written: Written): [string, string[]][] {
  const files = globSync(['plugins/**/*.ts', 'apps/server/src/**/*.ts'], {
    cwd: ROOT,
    exclude: (path) => NOT_PRODUCTION.test(`${path}/`),
  }).filter((file) => !NOT_PRODUCTION.test(file));
  const writers = files.map((file): [string, string[]] => [
    file,
    writesOf(written, readFileSync(resolve(ROOT, file), 'utf8')),
  ]);
  return writers.filter(([, writes]) => writes.length > 0).sort();
}

/*
 * A return counts units by `cod_order_item.id` (P5.S3), so only the placement and `applyEdit`, which refuses once goods
 * can come back, may write a line.
 */
describe('who writes the lines of an order', () => {
  it('is the placement, the edit projection, and what the buyer kept of them', () => {
    expect(productionWritersOf(LINES)).toEqual([
      ['plugins/order-intake/infrastructure/cod-order-acceptance.writer.ts', ['update', 'update']],
      ['plugins/order-intake/infrastructure/cod-order.projector.ts', ['delete', 'insert']],
      ['plugins/order-intake/infrastructure/cod-order.writer.ts', ['insert']],
    ]);
  });

  it('leaves the products of a pack to the one store behind OrderGoodsWriter (D6728)', () => {
    expect(productionWritersOf(COMPONENTS)).toEqual([
      ['plugins/order-intake/infrastructure/cod-order-acceptance.writer.ts', ['update', 'update']],
      ['plugins/order-intake/infrastructure/cod-order-item-component.repository.ts', ['insert']],
    ]);
  });

  it.each([
    ['this.lines = repositories.for(CodOrderItemEntity);\nawait this.lines.update(scope, where, patch);', ['update']],
    [
      'await connection.getRepository(ctx, CodOrderEntity);\nmanager.getRepository(CodOrderItemEntity).delete(id);',
      ['delete'],
    ],
    ['query(`UPDATE "cod_order_item" SET quantity = 0`)', ['update']],
    ['manager.insert(CodOrderItemEntity, row);', ['insert']],
    ['manager.update(CodOrderItemEntity, where, patch);', ['update']],
    ['manager.delete(\n  CodOrderItemEntity, where);', ['delete']],
    ['manager.upsert(CodOrderItemEntity, rows, keys);', ['upsert']],
    ['manager.save(CodOrderItemEntity, rows);', ['save']],
    ['manager.remove(CodOrderItemEntity, rows);', ['remove']],
    ['builder.insert().into(CodOrderItemEntity).values(rows);', ['into']],
    ['builder.delete().from(CodOrderItemEntity).where(where);', ['from']],
    ["builder.select().from(CodOrderItemEntity, 'item');", []],
    ['this.items = repositories.for(CodOrderItemEntity);\nawait this.items.find(scope);', []],
  ])('sees a write, and no read, in %j', (source, writes) => {
    expect(writesOf(LINES, source)).toEqual(writes);
  });
});
