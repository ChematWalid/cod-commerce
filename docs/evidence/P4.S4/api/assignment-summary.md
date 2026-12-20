# The summary: GET /orders/assignment-settings/summary

The mode, the open orders nobody holds (`unassignedOpen`), the ones reclaim gave up on (`flagged`), and the members who may see orders with their load and state (`eligible`, `at-limit`, `paused`, `inactive`) within the stores where the caller holds `orders.view-all` (D4424, D4408). Every picker (rules, bulk assign, the order page) reads `members`. `team.members.view` is required; the open count is Pending and Scheduled orders that are not spam.

### Open orders before the reclaim: one unassigned (taken back), the clerk paused with no load, Karim past his limit of 3 by hand

```http
GET http://127.0.0.1:23100/orders/assignment-settings/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c6-3TWN0ddkl2nIpSIYBpDnp1Otb5U"
date: Sun, 20 Dec 2026 09:42:52 GMT

{
  "mode": "evenly",
  "unassignedOpen": 1,
  "flagged": 0,
  "members": [
    {
      "administratorId": "2",
      "memberId": "<MEMBER_OWNER>",
      "name": "Demo Owner",
      "openOrders": 3,
      "maxOpenOrders": null,
      "state": "eligible"
    },
    {
      "administratorId": "5",
      "memberId": "<MEMBER_CLERK>",
      "name": "Orders Member",
      "openOrders": 0,
      "maxOpenOrders": null,
      "state": "paused"
    },
    {
      "administratorId": "10",
      "memberId": "<MEMBER_KARIM>",
      "name": "Karim Haddad",
      "openOrders": 4,
      "maxOpenOrders": 3,
      "state": "at-limit"
    }
  ]
}
```

### Karim has no team.members.view: 403, no member is named

```http
GET http://127.0.0.1:23100/orders/assignment-settings/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8d-teCiIBDrgjzAOt7afPq/BOqbwhg"
date: Sun, 20 Dec 2026 09:42:52 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T09:42:52.128Z",
  "path": "/orders/assignment-settings/summary"
}
```

### After the reclaim: one order flagged for a manager

```http
GET http://127.0.0.1:23100/orders/assignment-settings/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c7-4kUDKlJyQM9exiVtNvhknf71chs"
date: Sun, 20 Dec 2026 09:43:13 GMT

{
  "mode": "evenly",
  "unassignedOpen": 1,
  "flagged": 1,
  "members": [
    {
      "administratorId": "2",
      "memberId": "<MEMBER_OWNER>",
      "name": "Demo Owner",
      "openOrders": 3,
      "maxOpenOrders": null,
      "state": "eligible"
    },
    {
      "administratorId": "5",
      "memberId": "<MEMBER_CLERK>",
      "name": "Orders Member",
      "openOrders": 0,
      "maxOpenOrders": null,
      "state": "paused"
    },
    {
      "administratorId": "10",
      "memberId": "<MEMBER_KARIM>",
      "name": "Karim Haddad",
      "openOrders": 4,
      "maxOpenOrders": 10,
      "state": "eligible"
    }
  ]
}
```

