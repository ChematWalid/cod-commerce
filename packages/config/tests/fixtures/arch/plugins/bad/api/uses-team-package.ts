import { teamEntry } from '@cod/plugin-team';

/** Forbidden: api/ goes through its own application ports, never the team entry (P4.S4). */
export const teamInApi = teamEntry;
