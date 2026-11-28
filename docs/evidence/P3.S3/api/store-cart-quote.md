# POST /store/cart-quote

The priced cart (D3303): lines at their offer prices, the delivery of the chosen method, codes accepted or refused with a public reason, the nudge to the next tier, the total, and a signed `quoteToken` valid 15 minutes that an order must carry. The channel is forced to `storefront`; a phone is priced as a new buyer (D3317); a variant of another store is unavailable, never priced.

### One piece: the tier is not reached (skipped, `no_tier_reached`)

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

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

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"4a0-Fr1KfzyXsKAEnEark+a3/8j8tA4"
date: Sat, 28 Nov 2026 15:18:40 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "35",
      "productId": "21",
      "variantId": "35",
      "quantity": 1,
      "originalPrice": 3200,
      "unitPrice": 3200,
      "totalPrice": 3200,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 3200,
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
  "total": 3700,
  "savings": 0,
  "nudge": {
    "type": "next_tier",
    "offerId": "252453076328255488",
    "units": 1,
    "tierQuantity": 2,
    "saving": 640
  },
  "applied": [],
  "skipped": [
    {
      "offerId": "252453076328255488",
      "reason": "no_tier_reached"
    }
  ],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-11-28T15:33:40.000Z"
}
```

### Two pieces: 10 % off each, the nudge to 3 pieces, total = subtotal − discounts + delivery

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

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
  "phone": "+213555123456"
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"52c-D/d4gfFd/9qnX0lsMG7HVUGYABQ"
date: Sat, 28 Nov 2026 15:18:41 GMT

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
  "expiresAt": "2026-11-28T15:33:41.000Z"
}
```

### An unknown code: rejected (`not_found`), the total unchanged

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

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
  "phone": "+213555123456",
  "codes": [
    "NOPE"
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"4c4-wCKE7/0gliZFS27dh9yjOy+Kr6E"
date: Sat, 28 Nov 2026 15:18:41 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "35",
      "productId": "21",
      "variantId": "35",
      "quantity": 1,
      "originalPrice": 3200,
      "unitPrice": 3200,
      "totalPrice": 3200,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 3200,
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
  "total": 3700,
  "savings": 0,
  "nudge": {
    "type": "next_tier",
    "offerId": "252453076328255488",
    "units": 1,
    "tierQuantity": 2,
    "saving": 640
  },
  "applied": [],
  "skipped": [
    {
      "offerId": "252453076328255488",
      "reason": "no_tier_reached"
    }
  ],
  "rejectedCodes": [
    {
      "code": "NOPE",
      "reason": "not_found"
    }
  ],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-11-28T15:33:41.000Z"
}
```

### Code SAVE10: accepted, the total lower by 10 % of the product

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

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
  "phone": "+213555123456",
  "codes": [
    "SAVE10"
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"59b-OlYprE1FX3w6sX5RunIMFiQXSu8"
date: Sat, 28 Nov 2026 15:18:42 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "35",
      "productId": "21",
      "variantId": "35",
      "quantity": 1,
      "originalPrice": 3200,
      "unitPrice": 2880,
      "totalPrice": 2880,
      "discounts": [
        {
          "offerId": "252453079444623360",
          "kind": "product_discount",
          "amount": 320
        }
      ]
    }
  ],
  "discounts": [],
  "subtotal": 2880,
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
  "total": 3380,
  "savings": 320,
  "nudge": {
    "type": "next_tier",
    "offerId": "252453076328255488",
    "units": 1,
    "tierQuantity": 2,
    "saving": 640
  },
  "applied": [
    {
      "offerId": "252453079444623360",
      "kind": "product_discount",
      "amount": 320,
      "code": "SAVE10"
    }
  ],
  "skipped": [
    {
      "offerId": "252453076328255488",
      "reason": "no_tier_reached"
    }
  ],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-11-28T15:33:42.000Z"
}
```

### Two pieces with code SAVE10: the tier applies and the code is refused (`not_combinable`, the offers do not stack by default)

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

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
  "codes": [
    "SAVE10"
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"557-zD2ye7IpCeO9GdUmFneg9XQ/VCQ"
date: Sat, 28 Nov 2026 15:18:42 GMT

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
  "rejectedCodes": [
    {
      "code": "SAVE10",
      "reason": "not_combinable"
    }
  ],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-11-28T15:33:42.000Z"
}
```

### The French store, under a free-delivery offer: delivery 0

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_SECOND>

{
  "lines": [
    {
      "variantId": "34",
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

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"478-rQz96KxPxzlfDsyO9luDFYQlcrA"
date: Sat, 28 Nov 2026 15:18:42 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "34",
      "productId": "20",
      "variantId": "34",
      "quantity": 1,
      "originalPrice": 3800,
      "unitPrice": 3800,
      "totalPrice": 3800,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 3800,
  "discountTotal": 0,
  "delivery": {
    "resolved": true,
    "fee": 500,
    "overweightFee": 0,
    "waived": true,
    "price": 0,
    "freeShipping": true,
    "speed": "standard"
  },
  "total": 3800,
  "savings": 500,
  "nudge": null,
  "applied": [
    {
      "offerId": "252453093491347456",
      "kind": "free_delivery",
      "amount": 500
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
  "expiresAt": "2026-11-28T15:33:42.000Z"
}
```

### Another store's variant (the English store's), signed for the Arabic store: unavailable, no price, no token

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "lines": [
    {
      "variantId": "37",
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

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"1ad-pUh+4Q4zIE3H3CgXJCmqMhIsoS4"
date: Sat, 28 Nov 2026 15:18:43 GMT

{
  "currency": "DZD",
  "lines": [],
  "discounts": [],
  "subtotal": 0,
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
  "total": 500,
  "savings": 0,
  "nudge": null,
  "applied": [],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": false,
  "orderPricingMode": "quote",
  "unavailableVariantIds": [
    "37"
  ],
  "quoteToken": null,
  "expiresAt": null
}
```

### A landline phone: 400 with a code only

```http
POST http://127.0.0.1:23100/store/cart-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "phone": "0251234567"
}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"22-iQpa7m41XP+OHzXJ7m7thjcGIV4"
date: Sat, 28 Nov 2026 15:18:43 GMT

{
  "code": "pricing.invalid-request"
}
```

