# One price for every commune of a wilaya

"Set price for all communes" (D3140): a number becomes every commune's price, an absent price is left as stored, `null` clears the overrides. Run on the copy, on Alger (16); `delivery.pricing.edit`. Communes are cut to three.

### PUT /delivery-fees/:id/communes/16/prices

```http
PUT http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/communes/16/prices
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "homePrice": 500,
  "deskPrice": 300
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"511a-If2r6Pphz8crJjI1jSYIInzqCnw"

{
  "id": "<GROUP_COPY>",
  "name": "نسخة من خيار التسعير",
  "carrierId": null,
  "chargeOverweight": true,
  "overweightAllowanceKg": 5,
  "overweightRate": 50,
  "isPlatformDefault": false,
  "createdAt": "2026-11-28T12:12:52.570Z",
  "updatedAt": "2026-11-28T12:12:53.842Z",
  "rates": [
    {
      "provinceCode": "01",
      "homePrice": 1200,
      "deskPrice": 600,
      "baseHomePrice": 1100,
      "baseDeskPrice": 600,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": true
    },
    {
      "provinceCode": "02",
      "homePrice": 759,
      "deskPrice": 440,
      "baseHomePrice": 690,
      "baseDeskPrice": 400,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": true
    },
    {
      "provinceCode": "05",
      "homePrice": 850,
      "deskPrice": 400,
      "baseHomePrice": 850,
      "baseDeskPrice": 400,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": false
    },
    {
      "provinceCode": "06",
      "homePrice": 790,
      "deskPrice": 400,
      "baseHomePrice": 790,
      "baseDeskPrice": 400,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": false
    },
    {
      "provinceCode": "07",
      "homePrice": 950,
      "deskPrice": 500,
      "baseHomePrice": 950,
      "baseDeskPrice": 500,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": false
    },
    {
      "provinceCode": "16",
      "homePrice": 850,
      "deskPrice": 400,
      "baseHomePrice": 500,
      "baseDeskPrice": 400,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": true
    }
  ],
  "communeRates": [
    {
      "codeOns": 1601,
      "provinceCode": "16",
      "homePrice": 500,
      "deskPrice": 300,
      "baseHomePrice": null,
      "baseDeskPrice": null,
      "deliveryEnabled": null,
      "deskEnabled": null,
      "overridden": true
    },
    {
      "codeOns": 1602,
      "provinceCode": "16",
      "homePrice": 500,
      "deskPrice": 300,
      "baseHomePrice": null,
      "baseDeskPrice": null,
      "deliveryEnabled": null,
      "deskEnabled": null,
      "overridden": true
    },
    {
      "codeOns": 1603,
      "provinceCode": "16",
      "homePrice": 500,
      "deskPrice": 300,
      "baseHomePrice": null,
      "baseDeskPrice": null,
      "deliveryEnabled": null,
      "deskEnabled": null,
      "overridden": true
    }
  ],
  "ratesShown": "6 of 69",
  "communeRatesShown": "3 of 57"
}
```

### setDeliveryFeeProvinceCommunePrices (home 520, desk as stored)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "mutation ($groupId: String!, $input: DeliveryFeeCommunePricesInput!) { setDeliveryFeeProvinceCommunePrices(groupId: $groupId, provinceCode: \"16\", input: $input) { id communeRates { codeOns provinceCode homePrice deskPrice deliveryEnabled overridden } } }",
  "variables": {
    "groupId": "<GROUP_COPY>",
    "input": {
      "homePrice": 520
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"18dd-GrQhcXBAs9kn6UQlW7JestOnsp4"

{
  "data": {
    "setDeliveryFeeProvinceCommunePrices": {
      "id": "<GROUP_COPY>",
      "communeRates": [
        {
          "codeOns": 1601,
          "provinceCode": "16",
          "homePrice": 520,
          "deskPrice": 300,
          "deliveryEnabled": null,
          "overridden": true
        },
        {
          "codeOns": 1602,
          "provinceCode": "16",
          "homePrice": 520,
          "deskPrice": 300,
          "deliveryEnabled": null,
          "overridden": true
        },
        {
          "codeOns": 1603,
          "provinceCode": "16",
          "homePrice": 520,
          "deskPrice": 300,
          "deliveryEnabled": null,
          "overridden": true
        }
      ],
      "communeRatesShown": "3 of 57"
    }
  }
}
```

### PUT /delivery-fees/:id/communes/16/prices with no price: 400

```http
PUT http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/communes/16/prices
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"b8-6QO67hM8wR1LEbtHl0n3fIaRwxI"

{
  "statusCode": 400,
  "code": "delivery-pricing.invalid-input",
  "message": "Some of the delivery pricing details are not valid.",
  "path": "/delivery-fees/<GROUP_COPY>/communes/16/prices"
}
```

