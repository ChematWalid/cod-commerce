import { Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Permission } from '@vendure/core';
import { VendureMutationRefusedError } from '../domain/errors';
import { REFUSED_VENDURE_MUTATIONS } from '../domain/vendure-mutations';
import { OrderOpsApiError } from './error-mapping';

@Resolver()
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- its handlers come from the table below
export class VendureMutationsResolver {}

for (const [mutation, code] of Object.entries(REFUSED_VENDURE_MUTATIONS)) {
  const handlers = VendureMutationsResolver.prototype;
  const refusal: TypedPropertyDescriptor<() => never> = {
    configurable: true,
    value: () => {
      throw new OrderOpsApiError(new VendureMutationRefusedError(code));
    },
  };
  Object.defineProperty(handlers, mutation, refusal);
  Mutation(mutation)(handlers, mutation, refusal);
  Allow(Permission.Authenticated)(handlers, mutation, refusal);
}
