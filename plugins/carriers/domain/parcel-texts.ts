import { z } from 'zod';
import textsData from '../data/parcel-texts.json';

const text = z.string().min(1);

/** What we write on a parcel ourselves, in the language Algerian carriers print; a bad edit stops the boot. */
export const PARCEL_TEXTS = z
  .strictObject({
    openingAllowed: text,
    openingRefused: text,
    /** A line whose product and variant no longer have a name. */
    unnamedItem: text,
  })
  .parse(textsData);
