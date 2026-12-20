import { teamEntry } from '@cod/plugin-team';

/** Forbidden: application/ declares ports, never the team entry (P4.S4). */
export const teamInApplication = teamEntry;
