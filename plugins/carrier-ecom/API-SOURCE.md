# Ecom Delivery API: sources

Read 2026-12-24. **No official documentation is public**, so this plugin holds the connect form only (user, 2026-12-24). Behind the flag `experimental-carriers.enabled` an account can be saved; no parcel is ever sent. With the flag off merchants see "Coming soon".

- **Missing:** the official v2 document, and above all its exchange field: no public source shows one, so `supportsExchange` stays false.
- **Next step:** [issue 670](https://github.com/ChematWalid/cod-commerce/issues/670). Build the adapter only from the carrier's official document.
- **Form:** `docs/research/second-pass.md`, "Carriers (connect forms)".

Public repositories found, unofficial and unconfirmed, not used here:

- https://github.com/developing-off/dz-delivery/blob/0d02bfd536370c00ddde79d540fb3885dced9714/docs/PROVIDERS.md#ecom
- https://github.com/bighadj22/Wocart/tree/85cd631ee56a2b4d105ed375f1d0eb146f8b4e23/cod-server/src/carriers/ecom_delivery
