import type { TenantScope } from '@cod/shared';

export type StudyChange = 'create' | 'update' | 'duplicate' | 'delete';

export interface StudyActivityLog {
  record(tx: TenantScope, change: StudyChange, studyId: string): Promise<void>;
}

export const STUDY_ACTIVITY_LOG: unique symbol = Symbol('StudyActivityLog');
