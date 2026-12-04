# GET and POST /spam/allowed-phones, /spam/trusted-devices and /spam/blocks

The business-wide lists (D4506): never-hold numbers, trusted team devices (at most 50, D4504) and the block list. Reads need `orders.spam.view`, writes `orders.spam.manage` on every store of the business. An allow-listed number and a trusted device are accepted before any rule runs: below, an order named `test` with a one-digit number is placed, not held.

### Never-hold numbers before any is added: empty

```http
GET http://127.0.0.1:23100/spam/allowed-phones
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1d-zowyl8JHfSDhxnHPt40TODWB/g0"

{
  "items": [],
  "nextAfter": null
}
```

### Add 0666666666 (typed in the national format, stored as E.164)

```http
POST http://127.0.0.1:23100/spam/allowed-phones
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "phone": "0666666666"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5a-JZxsGCtbqg4VLJTIfldQX9ZCRlo"

{
  "id": "254661309541388288",
  "phone": "+213666666666",
  "createdAt": "2026-12-04T17:33:07.573Z"
}
```

### An order named test from the listed number is placed: 201 with a number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.11
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000072",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "test",
    "phone": "0666666666",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:08 GMT

{
  "id": "254661311869227008",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "test",
    "phone": "+213666666666",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000003"
}
```

### Trust device 71

```http
POST http://127.0.0.1:23100/spam/trusted-devices
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "deviceKey": "00000000-0000-4000-8000-000000000071"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"75-idZfuIM8WbuszJ11Uv4eQFAVqD0"

{
  "id": "254661312326406144",
  "deviceKey": "00000000-0000-4000-8000-000000000071",
  "createdAt": "2026-12-04T17:33:08.237Z"
}
```

### An order named test with phone 0555555555 from the trusted device is placed: 201 with a number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.12
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000071",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "test",
    "phone": "0555555555",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:08 GMT

{
  "id": "254661314616496128",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "test",
    "phone": "+213555555555",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000004"
}
```

### Never-hold numbers

```http
GET http://127.0.0.1:23100/spam/allowed-phones
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"77-sm8NXWy4r7wJt86m+JaN48zZhU8"

{
  "items": [
    {
      "id": "254661309541388288",
      "phone": "+213666666666",
      "createdAt": "2026-12-04T17:33:07.573Z"
    }
  ],
  "nextAfter": null
}
```

### Trusted devices

```http
GET http://127.0.0.1:23100/spam/trusted-devices
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"92-JR5RrONjyR+d4Zw5URBpONFqIDs"

{
  "items": [
    {
      "id": "254661312326406144",
      "deviceKey": "00000000-0000-4000-8000-000000000071",
      "createdAt": "2026-12-04T17:33:08.237Z"
    }
  ],
  "nextAfter": null
}
```

### The other business's trusted devices: none (business-wide lists never cross businesses)

```http
GET http://127.0.0.1:23100/spam/trusted-devices
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1d-zowyl8JHfSDhxnHPt40TODWB/g0"

{
  "items": [],
  "nextAfter": null
}
```

