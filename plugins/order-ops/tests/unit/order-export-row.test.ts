import { spreadsheetFormats } from '@cod/plugin-catalog-import';
import { describe, expect, it } from 'vitest';
import {
  cellsOf,
  headerIdsOf,
  nationalPhoneOf,
  type OrderExportSource,
  orderExportRowOf,
  templateColumnsOf,
  withoutIdleCollect,
} from '../../domain/order-export';

const SOURCE: OrderExportSource = {
  orderNumber: '#00000042',
  createdAt: new Date('2026-12-01T09:30:00.000Z'),
  status: 'Confirmed',
  customerName: 'أمينة بن علي',
  phoneE164: '+213555123456',
  wilayaName: 'Alger',
  communeName: 'Bab Ezzouar',
  address: '12 rue des Fleurs',
  deliveryType: 'home',
  itemCount: 3,
  subtotal: 7_500,
  discountTotal: 500,
  total: 7_600,
  collect: 7_600,
  offers: ['SUMMER', '5001'],
};

const FAR_AWAY = Date.now() + 60_000;
const LIMITS = { maxRows: 10, deadlineAt: FAR_AWAY, now: () => Date.now() };

/** The file of `template` over `sources`, as the export writes it. */
const tableOf = (template: 'delivery-sheet' | 'accounting', sources: readonly OrderExportSource[]) => {
  const columns = templateColumnsOf(template);
  const rows = sources.map((source) => cellsOf(orderExportRowOf(source), columns));
  return withoutIdleCollect(columns, { header: headerIdsOf(columns), rows });
};

describe('the cash column of an order export', () => {
  const EXCHANGE = { ...SOURCE, orderNumber: '#00000043', collect: 1_600 };

  it.each(['delivery-sheet', 'accounting'] as const)('says beside the total what an exchange collects (%s)', (id) => {
    const { header, rows } = tableOf(id, [SOURCE, EXCHANGE]);

    const total = header.indexOf('order-ops.export.total');
    expect(header[total + 1]).toBe('order-ops.export.collect');
    expect(rows.map((row) => row.slice(total, total + 2))).toEqual([
      [7_600, 7_600],
      [7_600, 1_600],
    ]);
  });

  it('is left out of a file whose orders all collect their total', () => {
    const { header, rows } = tableOf('accounting', [SOURCE, SOURCE]);

    expect(header).toEqual(headerIdsOf(templateColumnsOf('accounting')).filter((id) => !id.endsWith('.collect')));
    expect(rows[0]).toEqual([
      ...['#00000042', '2026-12-01 10:30', 'confirmed', 3, 7_500, 500, 600, 7_600],
      'SUMMER, 5001',
    ]);
  });

  it('keeps the header of a job queued before the column existed', () => {
    const header = headerIdsOf(templateColumnsOf('delivery-sheet')).slice(0, -1);
    const rows = [cellsOf(orderExportRowOf(SOURCE), templateColumnsOf('delivery-sheet'))];

    const table = withoutIdleCollect(templateColumnsOf('delivery-sheet'), { header, rows });

    expect(table.header).toEqual(header);
    expect(table.rows[0]).toHaveLength(header.length);
  });
});

describe('an order export row', () => {
  it('writes the delivery sheet: number, buyer, national phone, place, address, delivery and the COD total', () => {
    // Arrange
    const columns = templateColumnsOf('delivery-sheet');

    // Act
    const cells = cellsOf(orderExportRowOf(SOURCE), columns);

    // Assert
    expect(headerIdsOf(columns)).toEqual([
      'order-ops.export.order-number',
      'order-ops.export.customer-name',
      'order-ops.export.phone',
      'order-ops.export.wilaya',
      'order-ops.export.commune',
      'order-ops.export.address',
      'order-ops.export.delivery-type',
      'order-ops.export.total',
      'order-ops.export.collect',
    ]);
    expect(cells).toEqual([
      '#00000042',
      'أمينة بن علي',
      '0555123456',
      'Alger',
      'Bab Ezzouar',
      '12 rue des Fleurs',
      'home',
      7_600,
      7_600,
    ]);
  });

  it('writes the accounting sheet in whole DZD, delivery being what the total holds beyond the discounted lines', () => {
    // Act
    const cells = cellsOf(orderExportRowOf(SOURCE), templateColumnsOf('accounting'));

    // Assert
    expect(cells).toEqual([
      '#00000042',
      '2026-12-01 10:30',
      'confirmed',
      3,
      7_500,
      500,
      600,
      7_600,
      7_600,
      'SUMMER, 5001',
    ]);
    expect(cells.filter((cell) => typeof cell === 'number').every(Number.isInteger)).toBe(true);
  });

  it('keeps a foreign number in E.164 and blanks a missing number or address', () => {
    // Act
    const row = orderExportRowOf({ ...SOURCE, orderNumber: null, address: null, phoneE164: '+33612345678' });

    // Assert
    expect([row.orderNumber, row.address, row.phoneNational]).toEqual(['', '', '+33612345678']);
    expect(nationalPhoneOf('+213661000000')).toBe('0661000000');
  });

  it.each(['csv', 'xlsx'])('reads the national phone back from %s as text, its leading zero kept', async (format) => {
    // Arrange
    const adapter = spreadsheetFormats().get(format);
    const columns = templateColumnsOf('delivery-sheet');

    // Act
    const bytes = await adapter.writer.write(headerIdsOf(columns), [cellsOf(orderExportRowOf(SOURCE), columns)]);
    const read = await adapter.reader.read(bytes, LIMITS);

    // Assert
    expect(read.rows[1]?.cells[2]).toBe('0555123456');
    expect(read.rows[1]?.cells[1]).toBe('أمينة بن علي');
  });

  it('leaves the formula guard to the writers: a name starting with = is written as text, never run', async () => {
    // Arrange
    const adapter = spreadsheetFormats().get('csv');
    const row = orderExportRowOf({ ...SOURCE, customerName: '=HYPERLINK("x")' });

    // Act
    const bytes = await adapter.writer.write(['name'], [[row.customerName]]);

    // Assert
    expect(row.customerName).toBe('=HYPERLINK("x")');
    expect(new TextDecoder().decode(bytes)).toContain(`'=HYPERLINK`);
  });
});
