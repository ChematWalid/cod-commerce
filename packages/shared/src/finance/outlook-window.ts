import { z } from 'zod';
import windows from './outlook-windows.json';

/** How many days ahead the forecast may look. */
export const OUTLOOK_WINDOWS: readonly number[] = windows;

export const outlookWindowSchema = z.coerce.number().refine((days) => OUTLOOK_WINDOWS.includes(days));
