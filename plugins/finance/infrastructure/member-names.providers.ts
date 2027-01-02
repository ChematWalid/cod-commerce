import { VendureAdministratorNames } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import { NamedMembers } from '../application/named-members.service';

export const MEMBER_NAMES_PROVIDERS: Provider[] = [
  VendureAdministratorNames,
  {
    provide: NamedMembers,
    useFactory: (members: VendureAdministratorNames) => new NamedMembers(members),
    inject: [VendureAdministratorNames],
  },
];
