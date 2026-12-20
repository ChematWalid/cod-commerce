import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { describe, expect, it } from 'vitest';
import { DistributionPlugin } from '../../distribution.plugin';

describe('DistributionPlugin', () => {
  it('imports the order-ops module whose timeline and gates it uses', () => {
    // Act
    const imports: unknown = Reflect.getMetadata('imports', DistributionPlugin);

    // Assert
    expect(imports).toContain(OrderOpsPlugin);
  });
});
