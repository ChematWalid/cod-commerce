import { Logger } from '@vendure/core';
import type { RefusedFile } from './label-joiner';

/** Why a carrier's label is not printed; never anything of its content. */
interface LabelRefusal {
  readonly reason: RefusedFile['reason'] | 'too_large' | 'job_too_large';
  readonly bytes: number;
  readonly errorClass?: string | undefined;
}

/** One line for each carrier's label we do not print. */
export const labelRefused = ({ reason, bytes, errorClass }: LabelRefusal): void => {
  Logger.warn(JSON.stringify({ event: 'parcel.labels.pdf_unusable', reason, bytes, errorClass }), 'Tracking');
};
