import {
  calculateStudy,
  DomainError,
  type StudyBody,
  type StudyDefaults,
  type StudyView,
  type TenantScope,
} from '@cod/shared';
import { MAX_STUDIES } from '../domain/constants';
import { StudiesFullError, StudyNotFoundError } from '../domain/errors';
import type { SimulatorSignals } from './ports/simulator-signals.port';
import type { StudyActivityLog, StudyChange } from './ports/study-activity.port';
import type { StudiesLock, Study, StudyStore } from './ports/studies.port';

export interface StudiesPorts {
  readonly studies: StudyStore;
  readonly lock: StudiesLock;
  readonly activity: StudyActivityLog;
  readonly signals: SimulatorSignals;
  readonly defaultFees: Omit<StudyDefaults, 'usdRate'>;
}

const viewWithResults = ({ id, name, inputs, createdAt, updatedAt }: Study): StudyView => ({
  id,
  name,
  inputs,
  outputs: calculateStudy(inputs),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

export class StudiesService {
  constructor(private readonly ports: StudiesPorts) {}

  async list(scope: TenantScope): Promise<StudyView[]> {
    return (await this.ports.studies.list(scope)).map(viewWithResults);
  }

  async defaults(scope: TenantScope): Promise<StudyDefaults> {
    const newest = await this.ports.studies.newest(scope);
    return { ...this.ports.defaultFees, usdRate: newest?.inputs.usdRate ?? null };
  }

  async get(scope: TenantScope, id: string): Promise<StudyView> {
    return viewWithResults(await this.study(scope, id));
  }

  create(scope: TenantScope, body: StudyBody): Promise<StudyView> {
    return this.recorded(scope, 'create', async (tx) => viewWithResults(await this.addWithinLimit(tx, body)));
  }

  duplicate(scope: TenantScope, id: string, name: string): Promise<StudyView> {
    return this.recorded(scope, 'duplicate', async (tx) => {
      const { inputs } = await this.study(tx, id);
      return viewWithResults(await this.addWithinLimit(tx, { name, inputs }));
    });
  }

  update(scope: TenantScope, id: string, body: StudyBody): Promise<StudyView> {
    return this.recorded(scope, 'update', async (tx) => {
      const updated = await this.ports.studies.update(tx, id, body);
      if (updated === null) throw new StudyNotFoundError();
      return viewWithResults(updated);
    });
  }

  async remove(scope: TenantScope, id: string): Promise<void> {
    await this.recorded(scope, 'delete', async (tx) => {
      if (!(await this.ports.studies.delete(tx, id))) throw new StudyNotFoundError();
      return { id };
    });
  }

  private async recorded<T extends { readonly id: string }>(
    scope: TenantScope,
    change: StudyChange,
    work: (tx: TenantScope) => Promise<T>,
  ): Promise<T> {
    const { businessId } = scope;
    try {
      const changed = await this.ports.lock.exclusively(scope, async (tx) => {
        const result = await work(tx);
        await this.ports.activity.record(tx, change, result.id);
        return result;
      });
      this.ports.signals.changed({ change, businessId, studyId: changed.id });
      return changed;
    } catch (error: unknown) {
      if (!(error instanceof DomainError)) this.ports.signals.changeFailed({ change, businessId }, error);
      throw error;
    }
  }

  private async study(scope: TenantScope, id: string): Promise<Study> {
    const study = await this.ports.studies.find(scope, id);
    if (study === null) throw new StudyNotFoundError();
    return study;
  }

  private async addWithinLimit(lockedTx: TenantScope, body: StudyBody): Promise<Study> {
    if ((await this.ports.studies.count(lockedTx)) >= MAX_STUDIES) throw new StudiesFullError();
    return this.ports.studies.insert(lockedTx, body);
  }
}
