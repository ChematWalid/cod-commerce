import type { TenantScope } from '@cod/shared';
import type { LateBusinesses } from '../domain/ports/late-scan.port';

export async function* everyActiveBusiness(businesses: LateBusinesses): AsyncGenerator<TenantScope> {
  let after: string | undefined;
  do {
    const page = await businesses.after(after);
    yield* page.scopes;
    after = page.nextAfter;
  } while (after !== undefined);
}
