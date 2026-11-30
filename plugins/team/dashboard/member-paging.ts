import { MEMBERS_PAGE_SIZE, pageCountOf } from '@cod/shared';

/**
 * The page to show once the tab holds `total` members: past the last page (its rows were removed, deactivated or
 * revoked) it falls back to the last one, so the caller never lands on an empty page with no pager.
 */
export function clampedPage(page: number, total: number): number {
  return Math.min(page, pageCountOf(total, MEMBERS_PAGE_SIZE));
}
