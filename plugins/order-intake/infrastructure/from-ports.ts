import type { InjectionToken, Provider } from '@nestjs/common';

/**
 * A use case built from a port bundle whose keys are paired with their providers by name, never by position (pattern
 * of the offers' providers): a key missing from `tokens` fails typecheck. `wrap` decorates the bundle before use.
 */
export function fromPorts<Ports extends object>(
  type: new (ports: Ports) => object,
  tokens: Readonly<Record<keyof Ports, InjectionToken>>,
  wrap: (ports: Ports) => Ports = (ports) => ports,
): Provider {
  const keys = Object.keys(tokens) as (keyof Ports)[];
  return {
    provide: type,
    useFactory: (...values: unknown[]) =>
      new type(wrap(Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Ports)),
    inject: keys.map((key) => tokens[key]),
  };
}
