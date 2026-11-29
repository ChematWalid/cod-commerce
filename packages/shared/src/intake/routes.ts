/**
 * The api's signed order-intake routes (D3401), behind the same storefront guard as `STOREFRONT_API_ROUTES`: the
 * store is the signed one, never a body field. The browser reaches them only through the storefront relay.
 */
export const INTAKE_API_ROUTES = {
  orders: '/store/orders',
  abandoned: '/store/abandoned-checkouts',
  visitorsTrack: '/store/visitors/track',
  liveBeacon: '/store/live/beacon',
} as const;
