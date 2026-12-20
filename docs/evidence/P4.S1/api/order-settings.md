# Order settings: /order-settings

The business's two switches: `requireCancelReason` (the cancel policy) and `useLabelStatuses` (coloured Tracking labels). Reads need `orders.view`, the replace `store.settings.edit`. The defaults answer before the first save.

### Before the first save: the defaults, both off

```http
GET http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-vue/E4ZsggAWJR76yRSh15OL6Uo"
date: Fri, 04 Dec 2026 21:40:33 GMT

{
  "requireCancelReason": false,
  "useLabelStatuses": false
}
```

### A body off the contract: 400 invalid-input

```http
PUT http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "requireCancelReason": true
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"7b-YvflijcNwDuw1JxrBL0Oea1w2No"
date: Fri, 04 Dec 2026 21:40:33 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/order-settings"
}
```

