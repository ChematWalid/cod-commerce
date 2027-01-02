export const parcelUnconfirmedSql = (parcel: string): string => `${parcel}."state" = 'failed'
  AND ${parcel}."callStartedAt" IS NOT NULL AND ${parcel}."trackingNumber" IS NULL AND ${parcel}."ownOrderId" IS NULL
  AND ${parcel}."handledAt" IS NULL`;

const lastUnconfirmedSql = (parcel: string): string => `${parcelUnconfirmedSql(parcel)}
  AND NOT EXISTS (SELECT 1 FROM "parcel" later WHERE later."businessId" = ${parcel}."businessId"
    AND later."codOrderId" = ${parcel}."codOrderId" AND later."reference" = ${parcel}."reference"
    AND later."id" > ${parcel}."id")`;

export const parcelUnsettledSql = (parcel: string): string =>
  `${lastUnconfirmedSql(parcel)} AND ${parcel}."neverSentAt" IS NULL`;

export const parcelInDoubtSql = (parcel: string): string =>
  `${parcelUnsettledSql(parcel)} AND ${parcel}."foundNumber" IS NULL`;

export const parcelNotAdoptedSql = (parcel: string): string =>
  `${lastUnconfirmedSql(parcel)} AND ${parcel}."foundNumber" IS NOT NULL`;

export const parcelAwaitsAnswerSql = (parcel: string): string =>
  `${lastUnconfirmedSql(parcel)} AND (${parcel}."neverSentAt" IS NULL OR ${parcel}."foundNumber" IS NOT NULL)`;

export const parcelOfOpenStoreSql = (parcel: string): string => `EXISTS (SELECT 1 FROM "store" shop
  WHERE shop."businessId" = ${parcel}."businessId" AND shop."id" = ${parcel}."storeId" AND shop."status" = 'active')`;

export const ordersInDoubtSql = (businessIdSql: string): string => `SELECT doubted."codOrderId" FROM "parcel" doubted
  WHERE doubted."businessId" = ${businessIdSql} AND ${parcelAwaitsAnswerSql('doubted')}`;
