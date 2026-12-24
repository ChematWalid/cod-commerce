# Osen Express API: sources

Read 2026-12-24. **No official documentation is public**, so this plugin holds the connect form and the capabilities only (user, 2026-12-24). It is not registered: merchants see "Coming soon" and no parcel can be sent.

- **Missing:** everything needed to call it: host, paths, request and answer shapes, the login header, statuses and the parcel-opening field.
- **Next step:** [issue 672](https://github.com/ChematWalid/cod-commerce/issues/672). Build the adapter only from the carrier's official document.
- **Form:** `docs/research/second-pass.md`, "Carriers (connect forms)". Its "Customer may open the parcel" choice is the setting every carrier account already has (`openingAllowed`), so the form does not repeat it.

Public repositories found, unofficial and unconfirmed, not used here:

- https://github.com/DZBuild-com/dzship/blob/main/docs/couriers/osen-express.md
