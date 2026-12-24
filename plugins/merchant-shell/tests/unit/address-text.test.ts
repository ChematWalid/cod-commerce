import { isValidElement } from 'react';
import { describe, expect, it } from 'vitest';
import { AddressText } from '../../dashboard/components/address-text';

describe('AddressText (issue 626)', () => {
  it('lets an address that starts with a number keep its own direction', () => {
    // Arrange
    const address = '2 Chemin Cheikh Bachir';

    // Act
    const rendered = AddressText({ children: address });

    // Assert
    expect(isValidElement(rendered) && rendered.props).toEqual({
      children: address,
      style: { unicodeBidi: 'plaintext' },
    });
  });
});
