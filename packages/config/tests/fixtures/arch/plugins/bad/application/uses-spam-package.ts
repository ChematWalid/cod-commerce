import { spamEntry } from '@cod/plugin-spam';

/** Forbidden: application/ declares ports, it never imports the spam entry (D4704). */
export const spamInApplication = spamEntry;
