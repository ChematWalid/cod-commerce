# PUT /orders/:id/acceptance

Records what the buyer kept and the cash the courier took, delivery included. Needs `orders.acceptance.record`; changing what stands needs `orders.acceptance.correct` and a reason.

### Everything kept: 422

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-everything",
  "message": "The buyer kept everything, so there is nothing to record."
}
```

### Nothing kept: 422, the parcel came back instead

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-nothing",
  "message": "The buyer took nothing. Record the parcel as returned first."
}
```

### More kept than ordered: 422

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-units",
  "message": "Say how many of each product the buyer kept, and no more than were ordered."
}
```

### More cash than the order's total: 422

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:05 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-cash",
  "message": "Enter the cash the courier collected, up to the order's total."
}
```

### Another business: 404

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:05 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-uJ5Jk4Vl6bioPlqUylvdQaf4FiY"
date: Fri, 01 Jan 2027 15:50:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T15:50:05.839Z",
  "path": "/orders/264781422374424576/acceptance"
}
```

### Three shirts, one refused: 2 500 collected of 3 500, and the refused shirt is expected back

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-7+HVFgfIa5f/VRMQxhPPxk9Gla4"
date: Fri, 01 Jan 2027 15:50:05 GMT

{
  "acceptanceId": "264782241903677440",
  "version": "264782241903677440",
  "refusedReturnId": "264782241886900224"
}
```

### The same request again: the same answer, nothing written

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-7+HVFgfIa5f/VRMQxhPPxk9Gla4"
date: Fri, 01 Jan 2027 15:50:05 GMT

{
  "acceptanceId": "264782241903677440",
  "version": "264782241903677440",
  "refusedReturnId": "264782241886900224"
}
```

### A change without a reason: 422

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "264782241903677440",
  "cash": 1500
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-KQ/SINkaAQ/TY+6WeYuMSTuu0Vw"
date: Fri, 01 Jan 2027 15:50:06 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-reason",
  "message": "Say why you are changing this."
}
```

### A member who may record but not correct: 403

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "264782241903677440",
  "cash": 1500,
  "reason": "Counted again"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"82-DQ9QoBGdirQNCr1wmA1Iq4fO72Y"
date: Fri, 01 Jan 2027 15:50:06 GMT

{
  "statusCode": 403,
  "code": "returns.acceptance-forbidden",
  "message": "You don't have permission to do this. Ask the business owner."
}
```

### Somebody else recorded it since this member opened the form: 409

```http
PUT http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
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
date: Fri, 01 Jan 2027 15:50:06 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### A second order, recorded the same way

```http
PUT http://127.0.0.1:23100/orders/264781426086383616/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781425247522816",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": null,
  "cash": 2500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-47+xqyxk5FvlY/KKmSjVjJp9AP8"
date: Fri, 01 Jan 2027 15:50:07 GMT

{
  "acceptanceId": "264782246689378304",
  "version": "264782246689378304",
  "refusedReturnId": "264782246680989696"
}
```

### Corrected with a reason: one kept, 1 500 collected

```http
PUT http://127.0.0.1:23100/orders/264781426086383616/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781425247522816",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": "264782246689378304",
  "cash": 1500,
  "reason": "Counted again"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-V6X/lZ3R1nQK/eT9J/syvxBGpu4"
date: Fri, 01 Jan 2027 15:50:07 GMT

{
  "acceptanceId": "264782247515656193",
  "version": "264782247515656193",
  "refusedReturnId": "264782247507267584"
}
```

### The first request of that order arrives late, after the undo: 409, it is not recorded again

```http
PUT http://127.0.0.1:23100/orders/264781426086383616/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781425247522816",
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
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### A third order: one of three kept, two shirts are expected back

```http
PUT http://127.0.0.1:23100/orders/264781430083555328/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781429257277440",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null,
  "cash": 1500
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-3MIc+9d+UySr12H+L3bA3zBYmlM"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "acceptanceId": "264782252657872896",
  "version": "264782252657872896",
  "refusedReturnId": "264782252645289984"
}
```

### Both shirts arrive and are processed

```http
POST http://127.0.0.1:23100/orders/returns/process/264782252645289984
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
etag: W/"76-DfYOmiOUBgKTscQGQ81um8Ege78"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "id": "264782252645289984",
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
PUT http://127.0.0.1:23100/orders/264781430083555328/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781429257277440",
      "componentId": null,
      "quantity": 2
    }
  ],
  "seen": "264782252657872896",
  "cash": 2500,
  "reason": "Counted again"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"165-JSWF6X0iPJwtFBl3Fveto5QcKBM"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-contradicted",
  "message": "Some refused items were already processed in Returns. Confirm that this undoes it.",
  "returns": [
    {
      "id": "264782252645289984",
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
PUT http://127.0.0.1:23100/orders/264781476459974656/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781475721777152",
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
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-cash",
  "message": "Enter the cash the courier collected, up to the order's total."
}
```

### The same without cash: the server works the amounts out

```http
PUT http://127.0.0.1:23100/orders/264781476459974656/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781475721777152",
      "componentId": null,
      "quantity": 1
    }
  ],
  "seen": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-SPFdt7zqvlwUgUQrZ19X1YMFbes"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "acceptanceId": "264782254926991360",
  "version": "264782254926991360",
  "refusedReturnId": "264782254918602752"
}
```

### A parcel that came back: the buyer paid 500 for the delivery

```http
PUT http://127.0.0.1:23100/orders/264781447548637184/acceptance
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
etag: W/"5b-AzRfqY1Yr+JifrXMKyUMh9Lr2OM"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "acceptanceId": "264782256256585728",
  "version": "264782256256585728",
  "refusedReturnId": null
}
```

### A parcel that came back with nothing paid: the answer is kept

```http
PUT http://127.0.0.1:23100/orders/264781451289956352/acceptance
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
etag: W/"5b-Kn4P5m5M+Tn92QbCsPRBbSX6R60"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "acceptanceId": "264782256717959168",
  "version": "264782256717959168",
  "refusedReturnId": null
}
```

