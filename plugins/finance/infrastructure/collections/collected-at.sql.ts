/** When the money of `alias`, a `carrier_collection` row, was received: the day a report counts it on (issue 894). */
export const receivedAtSql = (alias: string): string => `${alias}."createdAt"`;
