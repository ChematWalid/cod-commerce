import { toast } from '@vendure/dashboard';
import type { PreConfirmWarningDto } from '../dto';
import { warningTextOf } from '../model/pre-confirm';

export function toastWarnings(warnings: readonly PreConfirmWarningDto[], text: (id: string) => string): void {
  for (const warning of warnings) {
    toast.warning(warningTextOf(warning, text).what, { description: warning.lines.join(', ') });
  }
}
