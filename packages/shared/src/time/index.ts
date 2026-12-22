import data from './time-zone.json';

export * from './business-day';
/** The time zone a business's days are counted in (issue 581). Data. */
export const BUSINESS_TIME_ZONE: string = data.timeZone;
