import { productInputSchema, productPatchSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { editorFormOf, emptyEditorForm } from '../../dashboard/model/editor-form';
import { createInputOf, isEmptyPatch, patchOf, slugHintIdOf } from '../../dashboard/model/editor-patch';
import { addValue, removeValue } from '../../dashboard/model/options-draft';
import { savedRunner } from './editor-fixtures';

const saved = editorFormOf(savedRunner);

describe('editor patch', () => {
  it('sends only changed fields', () => {
    // Arrange
    const form = {
      ...saved,
      title: 'Trail runner',
      oldPrice: '3000',
      settings: { ...saved.settings, isFragile: true },
    };

    // Act
    const patch = patchOf(saved, form);

    // Assert
    expect(patch).toEqual({ title: 'Trail runner', oldPrice: 3000, settings: { isFragile: true } });
    expect(productPatchSchema.safeParse(patch).success).toBe(true);
    expect(isEmptyPatch(patchOf(saved, saved))).toBe(true);
  });

  it('never sends for a pack whether orders go on without stock', () => {
    const pack = editorFormOf({
      ...savedRunner,
      type: 'pack',
      settings: { ...savedRunner.settings, allowOutOfStockOrders: null },
    });
    const switched = { ...pack.settings, soldOut: true, allowOutOfStockOrders: !pack.settings.allowOutOfStockOrders };

    const patch = patchOf(pack, { ...pack, settings: switched });
    const created = createInputOf({ ...emptyEditorForm(), title: 'Duo', type: 'pack' });

    expect(patch).toEqual({ settings: { soldOut: true } });
    expect(created.settings).not.toHaveProperty('allowOutOfStockOrders');
    expect(productInputSchema.safeParse(created).success).toBe(true);
    expect(createInputOf(saved).settings.allowOutOfStockOrders).toBe(true);
  });

  it('clears an optional field with null', () => {
    // Arrange
    const form = { ...saved, weight: '', description: '' };

    // Act
    const patch = patchOf(saved, form);

    // Assert
    expect(patch).toEqual({ weight: null, description: null });
  });

  it('sends variant edits by id', () => {
    // Arrange
    const variants = saved.variants.map((row) => (row.id === '102' ? { ...row, price: '3100', isHidden: true } : row));

    // Act
    const patch = patchOf(saved, { ...saved, variants });

    // Assert
    expect(patch).toEqual({ variants: [{ id: '102', price: 3100, isHidden: true }] });
    expect(productPatchSchema.safeParse(patch).success).toBe(true);
  });

  it('sends the options whole and drops edits of variants whose combination is removed', () => {
    // Arrange
    const options = removeValue(addValue(saved.options, 0, 'Green'), 1, 1);
    const variants = saved.variants.map((row) => ({ ...row, sku: `${row.sku}-X` }));

    // Act
    const patch = patchOf(saved, { ...saved, options, variants });

    // Assert
    expect(patch.optionGroups).toEqual([
      { name: 'Color', values: ['Red', 'Blue', 'Green'] },
      { name: 'Size', values: ['S'] },
    ]);
    expect(patch.variants).toEqual([
      { id: '101', sku: 'RUN-1-X' },
      { id: '103', sku: 'RUN-3-X' },
    ]);
  });

  it('sends what an old variant becomes, with the edits of that variant', () => {
    const options = [{ name: 'Model', values: ['One'] }];
    const variants = saved.variants.map((row) => ({ ...row, sku: `${row.sku}-X` }));
    const becomes = [{ variantId: '101', optionValues: ['One'] }];

    const patch = patchOf(saved, { ...saved, options, variants }, becomes);

    expect(patch).toEqual({ optionGroups: options, variants: [{ id: '101', sku: 'RUN-1-X' }], becomes });
    expect(productPatchSchema.safeParse(patch).success).toBe(true);
  });

  it('builds a create input the shared schema accepts, with the options and full settings', () => {
    // Arrange
    const form = {
      ...emptyEditorForm(),
      title: 'Runner',
      price: '2500',
      sku: 'RUN',
      options: [
        { name: 'Color', values: ['Red', 'Blue'] },
        { name: 'Size', values: ['S', 'M'] },
      ],
    };

    // Act
    const input = createInputOf(form);

    // Assert
    expect(input).toMatchObject({ title: 'Runner', price: 2500, sku: 'RUN', status: 'active' });
    expect(input.optionGroups).toHaveLength(2);
    expect(input).not.toHaveProperty('slug');
    expect(productInputSchema.safeParse(input).success).toBe(true);
  });

  it.each(['<p></p>', '<p> </p>', '<p><br></p>', '<p>&nbsp;</p>'])(
    'clears a description the rich-text editor left as empty markup %s',
    (description) => {
      // Arrange
      const form = { ...saved, description };

      // Act
      const patch = patchOf(saved, form);

      // Assert
      expect(patch).toEqual({ description: null });
      expect(createInputOf(form).description).toBeNull();
    },
  );

  it('keeps a description that has text', () => {
    // Arrange
    const form = { ...saved, description: '<p><strong>Light</strong> and fast</p>' };

    // Act
    const patch = patchOf(saved, form);

    // Assert
    expect(patch).toEqual({ description: '<p><strong>Light</strong> and fast</p>' });
  });

  it('keeps the saved slug when the field is cleared on an existing product, as its hint says', () => {
    // Arrange
    const form = { ...saved, slug: '  ' };

    // Act
    const patch = patchOf(saved, form);

    // Assert
    expect(patch).not.toHaveProperty('slug');
    expect(isEmptyPatch(patch)).toBe(true);
    expect(slugHintIdOf('7')).toBe('catalog.editor-slug-hint-edit');
  });

  it("says a new product's empty slug is made from its name", () => {
    // Act
    const hintId = slugHintIdOf(null);

    // Assert
    expect(hintId).toBe('catalog.editor-slug-hint');
  });

  it('neither holds nor sends collectionIds, so the collections block owns them (D2324)', () => {
    // Act
    const created = createInputOf({ ...emptyEditorForm(), title: 'Lamp' });
    const patch = patchOf(saved, saved);

    // Assert
    expect(emptyEditorForm()).not.toHaveProperty('collectionIds');
    expect(saved).not.toHaveProperty('collectionIds');
    expect(patch).not.toHaveProperty('collectionIds');
    expect(created).not.toHaveProperty('collectionIds');
  });
});
