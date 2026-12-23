// Evidence only (scripts/evidence/P5.S4.sh): mounted over the image's `guarded-carrier-http.js`, so no request of the
// run can reach a carrier. Every request goes to the synthetic carrier of the compose project, whatever its host.
/* global require, exports, URL, fetch, Buffer */
'use strict';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- it stands in for a compiled CommonJS module
const { CarrierUnavailableError } = require('@cod/shared');

exports.guardedCarrierHttp = (signal) => ({
  request: async (target, { method, headers, body }) => {
    const { host, pathname, search } = new URL(target);
    try {
      const url = `http://carrier:8790/${host}${pathname}${search}`;
      const answer = await fetch(url, { method, headers, body, signal, redirect: 'manual' });
      const bytes = Buffer.from(await answer.arrayBuffer());
      return { status: answer.status, headers: Object.fromEntries(answer.headers), body: bytes };
    } catch {
      throw new CarrierUnavailableError();
    }
  },
});
