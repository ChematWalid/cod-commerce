# Raise or lower the selected wilayas' prices

"Raise/lower by..." (D3140): by whole DZD or a whole percent (rounded half up, ADR 0004), on the home and/or desk price of the listed wilayas, stored as overrides of the kept base (D3107). Run on the copy: Adrar (01) and Alger (16) +100 DZD home, then Chlef (02) +10% home and desk. `delivery.pricing.edit`.

### POST /delivery-fees/:id/adjust (+100 DZD home)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/adjust
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "provinceCodes": [
    "01",
    "16"
  ],
  "kind": "amount",
  "value": 100,
  "home": true,
  "desk": false,
  "includeCommunes": false
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c62-b8j8gjrPnIDkWjMOWM+nYoOFSEo"

{
  "id": "<GROUP_COPY>",
  "name": "نسخة من خيار التسعير",
  "carrierId": null,
  "chargeOverweight": true,
  "overweightAllowanceKg": 5,
  "overweightRate": 50,
  "isPlatformDefault": false,
  "createdAt": "2026-11-28T12:12:52.570Z",
  "updatedAt": "2026-11-28T12:12:53.318Z",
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
      "homePrice": 690,
      "deskPrice": 400,
      "baseHomePrice": 690,
      "baseDeskPrice": 400,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": false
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
      "homePrice": 777,
      "deskPrice": null,
      "baseHomePrice": null,
      "baseDeskPrice": null,
      "deliveryEnabled": null,
      "deskEnabled": null,
      "overridden": true
    },
    {
      "codeOns": 1607,
      "provinceCode": "16",
      "homePrice": null,
      "deskPrice": null,
      "baseHomePrice": null,
      "baseDeskPrice": null,
      "deliveryEnabled": false,
      "deskEnabled": null,
      "overridden": false
    }
  ],
  "ratesShown": "6 of 69"
}
```

### adjustDeliveryFeeGroupPrices (+10% home and desk)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "mutation ($groupId: String!, $input: DeliveryFeePriceAdjustmentInput!) { adjustDeliveryFeeGroupPrices(groupId: $groupId, input: $input) { id name carrierId chargeOverweight overweightAllowanceKg overweightRate isPlatformDefault rates { provinceCode homePrice deskPrice baseHomePrice baseDeskPrice deliveryEnabled deskEnabled overridden } communeRates { codeOns provinceCode homePrice deskPrice baseHomePrice deliveryEnabled deskEnabled overridden } } }",
  "variables": {
    "groupId": "<GROUP_COPY>",
    "input": {
      "provinceCodes": [
        "02"
      ],
      "kind": "percent",
      "value": 10,
      "home": true,
      "desk": true
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"2c14-4tBlh/C4l7MvdLQbbxcwhrdVBOg"

{
  "data": {
    "adjustDeliveryFeeGroupPrices": {
      "id": "<GROUP_COPY>",
      "name": "نسخة من خيار التسعير",
      "carrierId": null,
      "chargeOverweight": true,
      "overweightAllowanceKg": 5,
      "overweightRate": 50,
      "isPlatformDefault": false,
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
          "homePrice": 777,
          "deskPrice": null,
          "baseHomePrice": null,
          "deliveryEnabled": null,
          "deskEnabled": null,
          "overridden": true
        },
        {
          "codeOns": 1607,
          "provinceCode": "16",
          "homePrice": null,
          "deskPrice": null,
          "baseHomePrice": null,
          "deliveryEnabled": false,
          "deskEnabled": null,
          "overridden": false
        }
      ],
      "ratesShown": "6 of 69"
    }
  }
}
```

### POST /delivery-fees/:id/adjust with no wilaya: 400

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/adjust
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "provinceCodes": [],
  "kind": "amount",
  "value": 100,
  "home": true,
  "desk": false
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"ac-Y0ULUhUzJK+dvBG0qUseZ+btmso"

{
  "statusCode": 400,
  "code": "delivery-pricing.invalid-input",
  "message": "Some of the delivery pricing details are not valid.",
  "path": "/delivery-fees/<GROUP_COPY>/adjust"
}
```

