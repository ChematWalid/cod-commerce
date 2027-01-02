import type { TenantScope } from '@cod/shared';
import { isReversedIn, type LostParcel } from '../../domain/dues/compensation';
import type { DuePorts } from './due-ports';

type Outcome = 'posted' | 'repeated';

export class LostParcelService {
  constructor(private readonly ports: Pick<DuePorts, 'dues'>) {}

  async open(tx: TenantScope, lost: LostParcel): Promise<Outcome> {
    const { isNew } = await this.ports.dues.openCompensation(tx, lost);
    return isNew ? 'posted' : 'repeated';
  }

  async reverse(tx: TenantScope, lost: LostParcel, correctedAt: Date): Promise<Outcome> {
    const { dues } = this.ports;
    const { compensation } = await dues.openCompensation(tx, lost);
    if (isReversedIn(await dues.entriesOf(tx, compensation.id))) return 'repeated';
    await dues.append(tx, compensation, { kind: 'reversed', amount: null, occurredAt: correctedAt });
    return 'posted';
  }
}
