import { siteWithPlaces } from './maystro-site';

/**
 * The one fake Maystro behind the test server's guarded client. It must not import the adapter: the mock of that client
 * waits for this file, and the adapter's own imports would wait for the mock.
 */
export const liveSite = siteWithPlaces();
