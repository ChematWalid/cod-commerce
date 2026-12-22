import { ParcelEventKeyEntity } from './parcel-event-key.entity';
import { ParcelEventEntity } from './parcel-event.entity';

/** Every table tracking owns; the plugin registers exactly these. */
export const TRACKING_ENTITIES = [ParcelEventEntity, ParcelEventKeyEntity];
