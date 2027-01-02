const lastUnconfirmedSql = (parcel: string): string => `${parcel}."state" = 'failed'
  AND ${parcel}."callStartedAt" IS NOT NULL AND ${parcel}."trackingNumber" IS NULL AND ${parcel}."ownOrderId" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "parcel" later WHERE later."businessId" = ${parcel}."businessId"
    AND later."codOrderId" = ${parcel}."codOrderId" AND later."reference" = ${parcel}."reference"
    AND later."id" > ${parcel}."id")`;

export const parcelUnsettledSql = (parcel: string): string =>
  `${lastUnconfirmedSql(parcel)} AND ${parcel}."neverSentAt" IS NULL`;

export const parcelInDoubtSql = (parcel: string): string =>
  `${parcelUnsettledSql(parcel)} AND ${parcel}."foundNumber" IS NULL`;

export const parcelNotAdoptedSql = (parcel: string): string =>
  `${lastUnconfirmedSql(parcel)} AND ${parcel}."foundNumber" IS NOT NULL`;

export const ordersInDoubtSql = (businessIdSql: string): string => `SELECT doubted."codOrderId" FROM "parcel" doubted
  WHERE doubted."businessId" = ${businessIdSql} AND ${lastUnconfirmedSql('doubted')}
    AND (doubted."neverSentAt" IS NULL OR doubted."foundNumber" IS NOT NULL)`;

/** The `cod_order` ids of a business with units off the shelf for a parcel nobody answered for. */
export const ordersHeldByDoubtSql = (businessIdSql: string): string => `SELECT held."codOrderId" FROM "parcel" held
  WHERE held."businessId" = ${businessIdSql} AND ${parcelUnsettledSql('held')}`;
