import type { PermissionKey } from '@cod/shared';

/**
 * The keys the handlers require (D2517), all of the permission catalogue. Status moves and codes are edits; a duplicate
 * is a create; what an offer brought is a sales figure.
 */
export const OFFER_PERMISSIONS = {
  view: 'offers.view',
  create: 'offers.create',
  edit: 'offers.edit',
  delete: 'offers.delete',
  viewFigures: 'analytics.view',
} as const satisfies Record<string, PermissionKey>;
