interface PermissionsAnswer {
  readonly data: { readonly effectivePermissions: { readonly permissions: readonly string[] } } | undefined;
  readonly isPlaceholderData: boolean;
}

export const heldPermissionsOf = ({ data, isPlaceholderData }: PermissionsAnswer): ReadonlySet<string> =>
  new Set(data === undefined || isPlaceholderData ? [] : data.effectivePermissions.permissions);
