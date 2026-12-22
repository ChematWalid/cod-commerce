# PATCH /orders/:id/carrier

The carrier one Confirmed order will be dispatched with (`orders.dispatch`). The store's default carrier is applied to new orders.

### Set the store's default carrier (Admin GraphQL updateStore)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId } }",
  "variables": {
    "id": "<STORE_DEMO>",
    "input": {
      "defaultCarrierId": "<ACCOUNT_EXPRESS>"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"5d-W2YCv3p1wGxAuS/m8eCQmP1Y3DE"
date: Tue, 22 Dec 2026 06:46:54 GMT

{
  "data": {
    "updateStore": {
      "id": "<STORE_DEMO>",
      "defaultCarrierId": "<ACCOUNT_EXPRESS>"
    }
  }
}
```

### A new order carries the store's default

```console
$ select "carrierAccountId" from cod_order where id = <the new order>
<ACCOUNT_EXPRESS>
```

### Change it while the order is Confirmed: 204

```http
PATCH http://127.0.0.1:23100/orders/261021666929283072/carrier
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "agentId": "<ACCOUNT_CENTRE>"
}

HTTP/1.1 204 No Content

```

### Another business's account: 404

```http
PATCH http://127.0.0.1:23100/orders/261021666929283072/carrier
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "agentId": "<ACCOUNT_SECOND>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"92-7w+wkIYiwJMNRds5CjLjVQkkevQ"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/orders/261021666929283072/carrier"
}
```

### The other business's owner on this order: 404

```http
PATCH http://127.0.0.1:23100/orders/261021666929283072/carrier
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "agentId": "<ACCOUNT_CENTRE>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7d-3LXrFfHWEU8MEVUK06BGoFLkg1k"

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/261021666929283072/carrier"
}
```

### An order that is not Confirmed: 409

```http
PATCH http://127.0.0.1:23100/orders/261021673686306816/carrier
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "agentId": "<ACCOUNT_CENTRE>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"a8-IXYRze/cLUCuRDD8TM4RICM0oO4"

{
  "statusCode": 409,
  "code": "carriers.order-not-confirmed",
  "message": "Confirm the order before choosing its delivery company.",
  "path": "/orders/261021673686306816/carrier"
}
```

### Clear the default

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId } }",
  "variables": {
    "id": "<STORE_DEMO>",
    "input": {
      "defaultCarrierId": null
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"4d-jsEzCtnxVSEu9KuFg+HNWdtXZxQ"
date: Tue, 22 Dec 2026 06:46:56 GMT

{
  "data": {
    "updateStore": {
      "id": "<STORE_DEMO>",
      "defaultCarrierId": null
    }
  }
}
```

