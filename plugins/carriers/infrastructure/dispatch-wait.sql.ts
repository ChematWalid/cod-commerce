export const askedByThisDispatchSql = (parcel: string): string =>
  `COALESCE(${parcel}."callStartedAt" >= ${parcel}."stateAt", false)`;

export const waitingSinceSql = (parcel: string): string =>
  `date_trunc('milliseconds', GREATEST(${parcel}."stateAt", ${parcel}."callStartedAt"))`;
