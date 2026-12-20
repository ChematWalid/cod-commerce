import { spamEntry } from '@cod/plugin-spam';

/** Forbidden: api/ goes through its own application ports, never the spam entry (D4704). */
export const spamInApi = spamEntry;
