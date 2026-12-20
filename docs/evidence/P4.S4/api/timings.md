# First-load timings of Team, Order distribution

Measured on the kept `cod-evidence` stack (image of 1399ff38) by `scripts/evidence/P4.S4-timings.mjs`: a fresh browser context, signed in as the demo owner, then the page opened. Synthetic data.

**Finding:** every request was fast (the slowest API call was 84 ms) and all 91 dashboard files had loaded; the page still showed only its title, never the settings, because its blocks are not direct children of `PageLayout` (see the report). The long wait is therefore not a cold bundle or a slow API call.

## First load of /team/distribution (cold cache, fresh context)

Mode field visible after **not shown within 90 s** (from `goto`).

### Dashboard scripts and styles: 91 files, 8 ms summed (they load in parallel)

| Request | Status | Duration |
| --- | --- | --- |
| `GET /assets/en-Dniz2YZ3.js` | 200 | 3 ms |
| `GET /assets/dashboard-Cx9Jh6-e.js` | 200 | 0 ms |
| `GET /assets/dashboard-DLWkZ2_J.css` | 200 | 0 ms |
| `GET /assets/ar-DAXz_ZGL.js` | 200 | 0 ms |
| `GET /assets/_virtual_plugin-translations-DVHm14Hj.js` | 200 | 0 ms |
| `GET /assets/dashboard-DAiGzogI.css` | 200 | 0 ms |
| `GET /assets/dashboard-BAwiKzcy.js` | 200 | 0 ms |
| `GET /assets/index-DWk6BJdV.js` | 200 | 0 ms |

(the 8 slowest)

### API calls: 22

| Request | Status | Duration |
| --- | --- | --- |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 84 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 82 ms |
| `GET http://127.0.0.1:23100/orders/assignment-settings/summary` | 200 | 31 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 31 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 21 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 21 ms |
| `GET http://127.0.0.1:23100/orders/assignment-settings` | 200 | 20 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 18 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 16 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 15 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 14 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 14 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 12 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 12 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 8 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 8 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 8 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 7 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 7 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 7 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 6 ms |
| `POST http://127.0.0.1:23100/admin-api` | 200 | 5 ms |

### The distribution endpoints from Node, warm (3 calls each)

| Endpoint | Status | Calls |
| --- | --- | --- |
| `GET /orders/assignment-settings` | 200 | 31 ms, 14 ms, 15 ms |
| `GET /orders/assignment-settings/summary` | 200 | 46 ms, 28 ms, 30 ms |
| `GET /orders/assignment-rules` | 200 | 14 ms, 8 ms, 7 ms |

