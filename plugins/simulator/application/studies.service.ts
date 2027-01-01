import {
  calculateStudy,
  DomainError,
  FINANCE_DEFAULTS,
  type StudyBody,
  type StudyDefaults,
  type StudyView,
  type TenantScope,
} from '@cod/shared';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { MAX_STUDIES } from '../domain/constants';
import { StudiesFullError, StudyKeyReusedError, StudyNotFoundError } from '../domain/errors';
import type { BusinessFees } from './ports/business-fees.port';
import type { SimulatorSignals } from './ports/simulator-signals.port';
import type { StudyActivityLog, StudyChange } from './ports/study-activity.port';
import type { StudiesLock, Study, StudyRequest, StudyStore } from './ports/studies.port';

export interface StudiesPorts {
  readonly studies: StudyStore;
  readonly lock: StudiesLock;
  readonly activity: StudyActivityLog;
  readonly signals: SimulatorSignals;
  readonly fees: BusinessFees;
  readonly defaultFees: Pick<StudyDefaults, 'codFee'>;
}

const viewWithResults = ({ id, name, inputs, createdAt, updatedAt }: Study): StudyView => ({
  id,
  name,
  inputs,
  outputs: calculateStudy(inputs),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

const hashOf = (target: string, body: object): string =>
  createHash('sha256')
    .update(JSON.stringify([target, body]))
    .digest('hex');

export class StudiesService {
  constructor(private readonly ports: StudiesPorts) {}

  async list(scope: TenantScope): Promise<StudyView[]> {
    return (await this.ports.studies.list(scope)).map(viewWithResults);
  }

  async defaults(scope: TenantScope, seesReturnFee: boolean): Promise<StudyDefaults> {
    const { studies, fees, defaultFees } = this.ports;
    const newest = await studies.newest(scope);
    const returnFee = seesReturnFee ? await fees.returnFee(scope) : FINANCE_DEFAULTS.returnFee;
    return { ...defaultFees, returnFee, usdRate: newest?.inputs.usdRate ?? null };
  }

  async get(scope: TenantScope, id: string): Promise<StudyView> {
    return viewWithResults(await this.study(scope, id));
  }

  create(scope: TenantScope, body: StudyBody, idempotencyKey: string): Promise<StudyView> {
    const request = { idempotencyKey, bodyHash: hashOf('create', body) };
    return this.addedOnce(scope, 'create', request, () => Promise.resolve(body));
  }

  duplicate(scope: TenantScope, id: string, name: string, idempotencyKey: string): Promise<StudyView> {
    const request = { idempotencyKey, bodyHash: hashOf(`duplicate:${id}`, { name }) };
    return this.addedOnce(scope, 'duplicate', request, async (tx) => ({
      name,
      inputs: (await this.study(tx, id)).inputs,
    }));
  }

  update(scope: TenantScope, id: string, body: StudyBody): Promise<StudyView> {
    return this.recorded(
      scope,
      'update',
      async (tx) => {
        const updated = await this.ports.studies.update(tx, id, body);
        if (updated === null) throw new StudyNotFoundError();
        return viewWithResults(updated);
      },
      (tx) => this.unchanged(tx, id, body),
    );
  }

  async remove(scope: TenantScope, id: string): Promise<void> {
    await this.recorded(scope, 'delete', async (tx) => {
      if (!(await this.ports.studies.delete(tx, id))) throw new StudyNotFoundError();
      return { id };
    });
  }

  private addedOnce(
    scope: TenantScope,
    change: 'create' | 'duplicate',
    request: StudyRequest,
    bodyOf: (tx: TenantScope) => Promise<StudyBody>,
  ): Promise<StudyView> {
    return this.recorded(
      scope,
      change,
      async (tx) => viewWithResults(await this.addWithinLimit(tx, await bodyOf(tx), request)),
      (tx) => this.addedEarlier(tx, request),
    );
  }

  private async addedEarlier(lockedTx: TenantScope, request: StudyRequest): Promise<StudyView | null> {
    const earlier = await this.ports.studies.findByKey(lockedTx, request.idempotencyKey);
    if (earlier === null) return null;
    if (earlier.bodyHash !== request.bodyHash) throw new StudyKeyReusedError();
    return viewWithResults(earlier);
  }

  private async unchanged(lockedTx: TenantScope, id: string, body: StudyBody): Promise<StudyView | null> {
    const current = await this.study(lockedTx, id);
    const same = isDeepStrictEqual({ name: current.name, inputs: current.inputs }, body);
    return same ? viewWithResults(current) : null;
  }

  private async recorded<T extends { readonly id: string }>(
    scope: TenantScope,
    change: StudyChange,
    work: (tx: TenantScope) => Promise<T>,
    doneEarlier: (tx: TenantScope) => Promise<T | null> = () => Promise.resolve(null),
  ): Promise<T> {
    const { businessId } = scope;
    try {
      const { result, isNew } = await this.ports.lock.exclusively(scope, async (tx) => {
        const earlier = await doneEarlier(tx);
        if (earlier !== null) return { result: earlier, isNew: false };
        const changed = await work(tx);
        await this.ports.activity.record(tx, change, changed.id);
        return { result: changed, isNew: true };
      });
      if (isNew) this.ports.signals.changed({ change, businessId, studyId: result.id });
      return result;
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

  private async addWithinLimit(lockedTx: TenantScope, body: StudyBody, request: StudyRequest): Promise<Study> {
    if ((await this.ports.studies.count(lockedTx)) >= MAX_STUDIES) throw new StudiesFullError();
    return this.ports.studies.insert(lockedTx, body, request);
  }
}
