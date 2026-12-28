import type { StudyBody, TenantScope } from '@cod/shared';

export interface Study extends StudyBody {
  readonly id: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StudyStore {
  list(scope: TenantScope): Promise<Study[]>;
  newest(scope: TenantScope): Promise<Study | null>;
  find(scope: TenantScope, id: string): Promise<Study | null>;
  count(scope: TenantScope): Promise<number>;
  insert(scope: TenantScope, body: StudyBody): Promise<Study>;
  update(scope: TenantScope, id: string, body: StudyBody): Promise<Study | null>;
  delete(scope: TenantScope, id: string): Promise<boolean>;
}

export interface StudiesLock {
  exclusively<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}

export const STUDY_STORE: unique symbol = Symbol('StudyStore');
export const STUDIES_LOCK: unique symbol = Symbol('StudiesLock');
