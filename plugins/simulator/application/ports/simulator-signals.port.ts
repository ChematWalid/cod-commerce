import type { BusinessId } from '@cod/shared';
import type { StudyChange } from './study-activity.port';

export interface ChangedStudy {
  readonly change: StudyChange;
  readonly businessId: BusinessId;
  readonly studyId: string;
}

export interface SimulatorSignals {
  changed(study: ChangedStudy): void;
  changeFailed(attempt: Omit<ChangedStudy, 'studyId'>, fault: unknown): void;
}
