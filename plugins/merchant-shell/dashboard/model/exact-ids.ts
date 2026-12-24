/**
 * The router reads an unquoted `?orderId=2616…` as a number, which rounds ids above 2^53, and rewrites the address with
 * the result. Quoted, as the router writes it itself, every digit survives. Apply before the router reads the address.
 */
export const withExactIds = (query: string): string => query.replace(/([?&][^=&]+=)(\d{16,})(?=&|$)/g, '$1%22$2%22');
