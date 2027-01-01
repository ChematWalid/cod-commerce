import { type StudyBody, type StudyInputs, type TenantScope, toBusinessId } from '@cod/shared';
import type { ChangedStudy, SimulatorSignals } from '../../application/ports/simulator-signals.port';
import type { StudyActivityLog } from '../../application/ports/study-activity.port';
import type { StudiesLock, Study, StudyRequest, StudyStore } from '../../application/ports/studies.port';
import { StudiesService } from '../../application/studies.service';

export const SCOPE: TenantScope = { businessId: toBusinessId('9101') };

export const BUSINESS_RETURN_FEE = 350;

export const INPUTS: StudyInputs = {
  buyPrice: 1200,
  salePrice: 3500,
  packagingCost: 50,
  codFee: 0,
  returnFee: 200,
  deliveryFeeDifference: -100,
  fixedCostsPerDay: 1000,
  adBudgetPerDayUsd: 20,
  adCostPerOrderUsd: 1.25,
  usdRate: 245.5,
  confirmationRate: 60,
  deliveryRate: 70,
};

class InMemoryStudies implements StudyStore {
  readonly rows: Study[] = [];
  private lastId = 0;

  list(): Promise<Study[]> {
    return Promise.resolve(this.rows.toReversed());
  }

  newest(): Promise<Study | null> {
    return Promise.resolve(this.rows.at(-1) ?? null);
  }

  find(_scope: TenantScope, id: string): Promise<Study | null> {
    return Promise.resolve(this.rows.find((row) => row.id === id) ?? null);
  }

  findByKey(_scope: TenantScope, idempotencyKey: string): Promise<Study | null> {
    return Promise.resolve(this.rows.find((row) => row.idempotencyKey === idempotencyKey) ?? null);
  }

  count(): Promise<number> {
    return Promise.resolve(this.rows.length);
  }

  insert(_scope: TenantScope, body: StudyBody, request: StudyRequest): Promise<Study> {
    this.lastId += 1;
    const at = new Date('2026-12-28T10:00:00Z');
    const study = { ...body, ...request, id: String(this.lastId), createdAt: at, updatedAt: at };
    this.rows.push(study);
    return Promise.resolve(study);
  }

  update(_scope: TenantScope, id: string, body: StudyBody): Promise<Study | null> {
    const index = this.rows.findIndex((row) => row.id === id);
    const row = this.rows[index];
    if (row === undefined) return Promise.resolve(null);
    const updated = { ...row, ...body, updatedAt: new Date('2026-12-28T11:00:00Z') };
    this.rows[index] = updated;
    return Promise.resolve(updated);
  }

  delete(_scope: TenantScope, id: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => row.id === id);
    if (index >= 0) this.rows.splice(index, 1);
    return Promise.resolve(index >= 0);
  }
}

export function studiesWorld() {
  const studies = new InMemoryStudies();
  const lockedBusinesses: string[] = [];
  const lock: StudiesLock = {
    exclusively: (scope, work) => {
      lockedBusinesses.push(scope.businessId);
      return work(scope);
    },
  };
  const recorded: [change: string, studyId: string][] = [];
  const activity: StudyActivityLog = {
    record: (_tx, change, studyId) => {
      recorded.push([change, studyId]);
      return Promise.resolve();
    },
  };
  const changes: ChangedStudy[] = [];
  const faults: unknown[] = [];
  const signals: SimulatorSignals = {
    changed: (study) => changes.push(study),
    changeFailed: (attempt, fault) => faults.push({ ...attempt, fault }),
  };
  const fees = { returnFee: () => Promise.resolve(BUSINESS_RETURN_FEE) };
  const service = new StudiesService({ studies, lock, activity, signals, fees, defaultFees: { codFee: 0 } });
  return { service, studies, lockedBusinesses, recorded, changes, faults };
}
