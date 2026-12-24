# Zimou Express API: sources

Read 2026-12-24. **No official documentation is public**, so this plugin holds the connect form only (user, 2026-12-24). Behind the flag `experimental-carriers.enabled` an account can be saved; no parcel is ever sent. With the flag off merchants see "Coming soon".

- **Missing:** any official document (`zimou.express/api/docs` answered 404), a webhook's payload and proof of origin, and which of two contradicting status lists is right.
- **Next step:** [issue 671](https://github.com/ChematWalid/cod-commerce/issues/671). Build the adapter only from the carrier's official document.
- **Form:** `docs/research/second-pass.md`, "Carriers (connect forms)".

Public repositories found, unofficial and unconfirmed, not used here:

- https://github.com/uften/courier/blob/HEAD/src/Adapters/ZimouAdapter.php
- https://github.com/cd0uze/courier-dz/blob/HEAD/src/adapters/ZimouAdapter.js
- https://github.com/KaziSTM/vargo/tree/HEAD/src/Services/Zimou
- https://github.com/alaeddineballalou-hub/pilotix/blob/HEAD/packages/core/src/couriers/zimou.ts
