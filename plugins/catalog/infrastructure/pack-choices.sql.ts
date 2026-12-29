interface PackedChoiceSql {
  readonly held: string;
  readonly variant: string;
}

const isOnSaleSql = (held: string, channelId: string): string => `EXISTS (
  SELECT 1 FROM "product" "sold"
  JOIN "product_channels_channel" "listed" ON "listed"."productId" = "sold"."id" AND "listed"."channelId" = ${channelId}
  WHERE "sold"."id" = ${held}."productId" AND "sold"."deletedAt" IS NULL AND "sold"."enabled")`;

export const canBePackedSql = ({ held, variant }: PackedChoiceSql, channelId: string): string =>
  `${variant}."productId" = ${held}."productId"
  AND ${variant}."deletedAt" IS NULL AND ${variant}."enabled"
  AND (${variant}."id" = ${held}."variantId"
    OR (${held}."variantId" IS NULL AND ${variant}."customFieldsIshidden" IS NOT TRUE))
  AND ${isOnSaleSql(held, channelId)}`;
