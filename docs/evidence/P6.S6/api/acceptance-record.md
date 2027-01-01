# PUT /orders/:id/acceptance

Records what the buyer kept and the cash the courier took, delivery included. Needs `orders.acceptance.record`; changing what stands needs `orders.acceptance.correct` and a reason.

### Everything kept for less than the total: 422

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
  "cash": 3499
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"82-2a6HUa6I4ip3trfYwdWc6UG8PsY"
date: Fri, 01 Jan 2027 18:55:05 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-everything",
  "message": "If the buyer kept everything, the cash is the order's total."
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
date: Fri, 01 Jan 2027 18:55:06 GMT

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
date: Fri, 01 Jan 2027 18:55:06 GMT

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
date: Fri, 01 Jan 2027 18:55:06 GMT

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
date: Fri, 01 Jan 2027 18:55:06 GMT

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
etag: W/"8f-+DzlewTYSrB6lOqdZxi/q/+yz5w"
date: Fri, 01 Jan 2027 18:55:07 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:55:07.388Z",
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
etag: W/"6b-7XbwXBVdFQJUj176kQRsQOb9wIM"
date: Fri, 01 Jan 2027 18:55:07 GMT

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
etag: W/"6b-7XbwXBVdFQJUj176kQRsQOb9wIM"
date: Fri, 01 Jan 2027 18:55:07 GMT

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
date: Fri, 01 Jan 2027 18:55:07 GMT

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
date: Fri, 01 Jan 2027 18:55:08 GMT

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
date: Fri, 01 Jan 2027 18:55:08 GMT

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
      "itemId": "264827779265069056",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-W5hTA22H6bjxrEnttUagJHAiBBI"
date: Fri, 01 Jan 2027 18:55:09 GMT

{
  "acceptanceId": "<FIRST_VERSION>",
  "version": "<FIRST_VERSION>",
  "refusedReturnId": "264828812125011968"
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
      "itemId": "264827779265069056",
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
etag: W/"6b-o3BLXAtjw0wIB2HoImHEkzZJkCE"
date: Fri, 01 Jan 2027 18:55:09 GMT

{
  "acceptanceId": "<SECOND_VERSION>",
  "version": "<SECOND_VERSION>",
  "refusedReturnId": "264828813408468992"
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
      "itemId": "264827779265069056",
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
date: Fri, 01 Jan 2027 18:55:10 GMT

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
      "itemId": "264827783518093312",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null,
  "cash": 1500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-ChAIsZPE7cEaSMBx5yqDjcVJyeg"
date: Fri, 01 Jan 2027 18:55:11 GMT

{
  "acceptanceId": "264828820794638336",
  "version": "264828820794638336",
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
      "variantId": "76",
      "totalQuantity": 2,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-4LKSWNZoMq8IaKgslX94XIxaGQY"
date: Fri, 01 Jan 2027 18:55:11 GMT

{
  "id": "<PROCESSED_RETURN>",
  "lines": [
    {
      "productId": "48",
      "variantId": "76",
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
      "itemId": "264827783518093312",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": "264828820794638336",
  "cash": 2500,
  "reason": "Counted again"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"165-K/X9TPNgWh0q9FrDwKPuGR4ReKU"
date: Fri, 01 Jan 2027 18:55:11 GMT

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
      "itemId": "264827837926604800",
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
date: Fri, 01 Jan 2027 18:55:11 GMT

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
      "itemId": "264827837926604800",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-2utL5cOu531GPwdIc79udqUhQ10"
date: Fri, 01 Jan 2027 18:55:11 GMT

{
  "acceptanceId": "264828823944560640",
  "version": "264828823944560640",
  "refusedReturnId": "264828823931977728"
}
```

### The buyer kept and paid for everything: the answer is kept, and no return is opened

```http
PUT http://127.0.0.1:23100/orders/<ORDER_WHOLE>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264827774768775168",
      "componentId": null,
      "quantity": 3
    }
  ],
  "seen": null,
  "cash": 3500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5b-b8y9qGcl4M2YNj4/XsJ65q1bbwg"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "acceptanceId": "264828826381451264",
  "version": "264828826381451264",
  "refusedReturnId": null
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
etag: W/"5b-zzOb6qujgFe8+zk4p18xaREmAgQ"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "acceptanceId": "264828827337752576",
  "version": "264828827337752576",
  "refusedReturnId": null
}
```

### A parcel that came back with nothing paid: the answer is kept

```http
PUT http://127.0.0.1:23100/orders/<ORDER_UNPAID_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [],
  "seen": null,
  "cash": 0
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5b-aO7+Yn8G9OuZ7hO6rnMSGrL3yKE"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "acceptanceId": "264828827912372224",
  "version": "264828827912372224",
  "refusedReturnId": null
}
```

