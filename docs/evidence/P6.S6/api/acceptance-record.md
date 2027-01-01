# PUT /orders/:id/acceptance

Records what the buyer kept and the cash the courier took, delivery included. Needs `orders.acceptance.record`; changing what stands needs `orders.acceptance.correct` and a reason.

### Everything kept: 422

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 3
    }
  ],
  "seen": null,
  "cash": 3500
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-PbUkgmQQ5ReULzgYUyGebyVVgz8"
date: Tue, 29 Dec 2026 11:00:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-everything",
  "message": "The buyer kept everything, so there is nothing to record."
}
```

### Nothing kept: 422, the parcel came back instead

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 0
    }
  ],
  "seen": null,
  "cash": 0
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-th84Qn8PJbapCJxZL2x89Hv16+Q"
date: Tue, 29 Dec 2026 11:00:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-nothing",
  "message": "The buyer took nothing. Record the parcel as returned first."
}
```

### More kept than ordered: 422

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 4
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8c-cRUMcx7qpEAet0TadlDc47imwBQ"
date: Tue, 29 Dec 2026 11:00:05 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-units",
  "message": "Say how many of each product the buyer kept, and no more than were ordered."
}
```

### More cash than the order's total: 422

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 3501
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7e-0QsFehPS+s8+y4MnwmVrekkCpGg"
date: Tue, 29 Dec 2026 11:00:05 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-cash",
  "message": "Enter the cash the courier collected, up to the order's total."
}
```

### Another business: 404

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Tue, 29 Dec 2026 11:00:05 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-+2eexx1Do9Q3QYDbkNyA7vqR/94"
date: Tue, 29 Dec 2026 11:00:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:00:05.943Z",
  "path": "/orders/<ORDER_KEPT>/acceptance"
}
```

### Three shirts, one refused: 2 500 collected of 3 500, and the refused shirt is expected back

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-cHf7kh9ZBYHrisM7ErmaEbZ1GoI"
date: Tue, 29 Dec 2026 11:00:06 GMT

{
  "acceptanceId": "<ACCEPTANCE>",
  "version": "<ACCEPTANCE>",
  "refusedReturnId": "<REFUSED_RETURN>"
}
```

### The same request again: the same answer, nothing written

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-cHf7kh9ZBYHrisM7ErmaEbZ1GoI"
date: Tue, 29 Dec 2026 11:00:06 GMT

{
  "acceptanceId": "<ACCEPTANCE>",
  "version": "<ACCEPTANCE>",
  "refusedReturnId": "<REFUSED_RETURN>"
}
```

### A change without a reason: 422

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "<ACCEPTANCE>",
  "cash": 1500
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-KQ/SINkaAQ/TY+6WeYuMSTuu0Vw"
date: Tue, 29 Dec 2026 11:00:06 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-reason",
  "message": "Say why you are changing this."
}
```

### A member who may record but not correct: 403

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "<ACCEPTANCE>",
  "cash": 1500,
  "reason": "Counted again"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"82-DQ9QoBGdirQNCr1wmA1Iq4fO72Y"
date: Tue, 29 Dec 2026 11:00:07 GMT

{
  "statusCode": 403,
  "code": "returns.acceptance-forbidden",
  "message": "You don't have permission to do this. Ask the business owner."
}
```

### Somebody else recorded it since this member opened the form: 409

```http
PUT http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null,
  "cash": 1500
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"87-IBQncN9z55K9U6Xcey4mhRfgOso"
date: Tue, 29 Dec 2026 11:00:07 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### A second order, recorded the same way

```http
PUT http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621712287895552",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-O2d1Y2RxFnpxpymkYIDkSG9z2E8"
date: Tue, 29 Dec 2026 11:00:07 GMT

{
  "acceptanceId": "<FIRST_VERSION>",
  "version": "<FIRST_VERSION>",
  "refusedReturnId": "263622103398354944"
}
```

### Corrected with a reason: one kept, 1 500 collected

```http
PUT http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621712287895552",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "<FIRST_VERSION>",
  "cash": 1500,
  "reason": "Counted again"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-TbjIpccNJz+ztZ8tpxjHO3VE1w0"
date: Tue, 29 Dec 2026 11:00:07 GMT

{
  "acceptanceId": "<SECOND_VERSION>",
  "version": "<SECOND_VERSION>",
  "refusedReturnId": "263622104291741696"
}
```

### The first request of that order arrives late, after the undo: 409, it is not recorded again

```http
PUT http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621712287895552",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"87-IBQncN9z55K9U6Xcey4mhRfgOso"
date: Tue, 29 Dec 2026 11:00:08 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### A third order: one of three kept, two shirts are expected back

```http
PUT http://127.0.0.1:23100/orders/<ORDER_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621715693670400",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null,
  "cash": 1500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-ESBK5f7Rzxs4BzM2J0ULIj1i7ts"
date: Tue, 29 Dec 2026 11:00:08 GMT

{
  "acceptanceId": "263622109891137536",
  "version": "263622109891137536",
  "refusedReturnId": "<PROCESSED_RETURN>"
}
```

### Both shirts arrive and are processed

```http
POST http://127.0.0.1:23100/orders/returns/process/<PROCESSED_RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "75",
      "totalQuantity": 2,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-WJl3xOVLKDC0TFCNMyegOeBXVgE"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "id": "<PROCESSED_RETURN>",
  "lines": [
    {
      "productId": "47",
      "variantId": "75",
      "restockQty": 2,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

### Then staff say that two were kept: 409, the processed return says otherwise and is named

```http
PUT http://127.0.0.1:23100/orders/<ORDER_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621715693670400",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": "263622109891137536",
  "cash": 2500,
  "reason": "Counted again"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"165-be7DC7hoO/TG54WVJ9uDZqGx1lw"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-contradicted",
  "message": "Some refused items were already processed in Returns. Confirm that this undoes it.",
  "returns": [
    {
      "id": "<PROCESSED_RETURN>",
      "kind": "refused",
      "restock": 2,
      "damaged": 0,
      "missing": 0,
      "moves": [
        {
          "name": "Synthetic silk shirt",
          "move": "off-shelf",
          "quantity": 2
        }
      ],
      "countedSince": []
    }
  ],
  "mayReverse": true
}
```

### An exchange with typed cash: 422

```http
PUT http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621755464060928",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null,
  "cash": 500
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7e-0QsFehPS+s8+y4MnwmVrekkCpGg"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-cash",
  "message": "Enter the cash the courier collected, up to the order's total."
}
```

### The same without cash: the server works the amounts out

```http
PUT http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "263621755464060928",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-/k8kH3HVg3zqCERrbkpOWo4bm64"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "acceptanceId": "263622112269307904",
  "version": "263622112269307904",
  "refusedReturnId": "263622112260919296"
}
```

### A parcel that came back: the buyer paid 500 for the delivery

```http
PUT http://127.0.0.1:23100/orders/<ORDER_PAID_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [],
  "seen": null,
  "cash": 500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5b-eS6PM8bHjpoeeeHO9dIKakL/8TQ"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "acceptanceId": "263622113661816832",
  "version": "263622113661816832",
  "refusedReturnId": null
}
```

### A parcel that came back with nothing paid: 422, there is nothing to record

```http
PUT http://127.0.0.1:23100/orders/<ORDER_CAME_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [],
  "seen": null,
  "cash": 0
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7e-0QsFehPS+s8+y4MnwmVrekkCpGg"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-cash",
  "message": "Enter the cash the courier collected, up to the order's total."
}
```

