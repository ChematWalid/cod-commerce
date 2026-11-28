# Same-origin relay (/api/store/*)

The browser never calls the api: the storefront relays its own pages' calls, names the store of the `Host` itself and signs the call (ADR 0008). A POST must come from the store's origin and carry a JSON body of at most 32 KiB without a query string; a refusal is answered before any api call, with an empty body. Upstream refusals reach the browser as `{ code }` only; quote answers keep the api's `Date` (token freshness, D3315).

### Shipping quote from the store's origin

```http
POST http://127.0.0.1:23001/api/store/shipping-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 15:18:45 GMT

{
  "baseFee": 500,
  "overweightFee": 0,
  "totalFee": 500,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Cart quote with a client `storeId` of another store: dropped, the host's store is priced (its tier applies)

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 2
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456",
  "storeId": "<STORE_EN>"
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 15:18:45 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "35",
      "productId": "21",
      "variantId": "35",
      "quantity": 2,
      "originalPrice": 3200,
      "unitPrice": 2880,
      "totalPrice": 5760,
      "discounts": [
        {
          "offerId": "252453076328255488",
          "kind": "quantity",
          "amount": 640
        }
      ]
    }
  ],
  "discounts": [],
  "subtotal": 5760,
  "discountTotal": 0,
  "delivery": {
    "resolved": true,
    "fee": 500,
    "overweightFee": 0,
    "waived": false,
    "price": 500,
    "freeShipping": false,
    "speed": "standard"
  },
  "total": 6260,
  "savings": 640,
  "nudge": {
    "type": "next_tier",
    "offerId": "252453076328255488",
    "units": 1,
    "tierQuantity": 3,
    "saving": 1920
  },
  "applied": [
    {
      "offerId": "252453076328255488",
      "kind": "quantity",
      "amount": 640
    }
  ],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-11-28T15:33:45.000Z"
}
```

### A foreign Origin: 403, empty

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: https://evil.example
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 403 Forbidden
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:46 GMT
```

### No Origin and Sec-Fetch-Site: cross-site: 403, empty

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Sec-Fetch-Site: cross-site
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 403 Forbidden
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:46 GMT
```

### A query string on a POST: 400, empty

```http
POST http://127.0.0.1:23001/api/store/cart-quote?storeId=1
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:46 GMT
```

### Content-Type text/plain: 415, empty

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: text/plain

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 415 Unsupported Media Type
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:46 GMT
```

### A 40 KB body: 413, empty (the body is read as a stream and cut at 32 KiB)

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "lines": [],
  "pad": "x… (40,000 characters)"
}

HTTP/1.1 413 Payload Too Large
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:46 GMT
```

### Provinces of the store (cut to 3 by the script)

```http
GET http://127.0.0.1:23001/api/store/provinces
Host: demo.localhost

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 15:18:46 GMT

[
  {
    "id": "01",
    "code": "01",
    "name": "Adrar",
    "arabicName": "أدرار",
    "names": [
      "أدرار"
    ]
  },
  {
    "id": "02",
    "code": "02",
    "name": "Chlef",
    "arabicName": "الشلف",
    "names": [
      "الشلف",
      "Ech Cheliff"
    ]
  },
  {
    "id": "03",
    "code": "03",
    "name": "Laghouat",
    "arabicName": "الأغواط",
    "names": [
      "الأغواط"
    ]
  },
  {
    "provincesCutByScript": 66
  }
]
```

### Algiers with its communes and their desk and home flags (cut to 3 communes by the script)

```http
GET http://127.0.0.1:23001/api/store/provinces/16
Host: demo.localhost

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 15:18:47 GMT

{
  "id": "16",
  "code": "16",
  "name": "Alger",
  "arabicName": "الجزائر",
  "names": [
    "الجزائر",
    "Algiers",
    "El Djazair"
  ],
  "towns": [
    {
      "id": "1601",
      "codeOns": 1601,
      "provinceCode": "16",
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى",
      "names": [
        "الجزائر الوسطى"
      ],
      "isStopdesk": true,
      "isHomeDelivery": true
    },
    {
      "id": "1602",
      "codeOns": 1602,
      "provinceCode": "16",
      "name": "Sidi M'Hamed",
      "arabicName": "سيدي امحمد",
      "names": [
        "سيدي امحمد"
      ],
      "isStopdesk": true,
      "isHomeDelivery": true
    },
    {
      "id": "1603",
      "codeOns": 1603,
      "provinceCode": "16",
      "name": "El Madania",
      "arabicName": "المدنية",
      "names": [
        "المدنية"
      ],
      "isStopdesk": false,
      "isHomeDelivery": true
    }
  ],
  "townsCutByScript": 54
}
```

### Another store's storeId: 400, empty, no api call

```http
GET http://127.0.0.1:23001/api/store/provinces/16?storeId=<STORE_EN>
Host: demo.localhost

HTTP/1.1 400 Bad Request
cache-control: private, no-store
date: Sat, 28 Nov 2026 15:18:47 GMT
```

