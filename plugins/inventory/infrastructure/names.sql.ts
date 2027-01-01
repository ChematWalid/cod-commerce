export const nameSql = (table: string, baseId: string): string =>
  `COALESCE((SELECT named.name FROM ${table} named WHERE named."baseId" = ${baseId}
     ORDER BY (named."languageCode" = :language) DESC, named.id LIMIT 1), '')`;
