import { ParcelEndCorrectionEntity } from './parcel-end-correction.entity';
import { ParcelEndEntity } from './parcel-end.entity';
import { ParcelEventKeyEntity } from './parcel-event-key.entity';
import { ParcelEventEntity } from './parcel-event.entity';
import { LabelJobEntity } from './labels/label-job.entity';

/** Every table tracking owns; the plugin registers exactly these. */
export const TRACKING_ENTITIES = [
  ParcelEventEntity,
  ParcelEventKeyEntity,
  ParcelEndEntity,
  ParcelEndCorrectionEntity,
  LabelJobEntity,
];
