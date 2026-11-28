# Copy a pricing option

A new option of the same store with the source's settings, wilaya rows (base prices, overrides, switches) and commune rows, under the given name (D3140); `delivery.pricing.create` and `view` (D3143), 201. It is never a platform default. Rows are cut as in the other transcripts.

### POST /delivery-fees/:id/duplicate

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_EVIDENCE>/duplicate
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "نسخة من خيار التسعير"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2c63-eRX89fYo2+1t16/NpKqeU2aZ8PU"

{
  "id": "<GROUP_COPY>",
  "name": "نسخة من خيار التسعير",
  "carrierId": null,
  "chargeOverweight": true,
  "overweightAllowanceKg": 5,
  "overweightRate": 50,
  "isPlatformDefault": false,
  "createdAt": "2026-11-28T12:12:52.570Z",
  "updatedAt": "2026-11-28T12:12:52.602Z",
  "rates": [
    {
      "provinceCode": "01",
      "homePrice": 1100,
      "deskPrice": 600,
      "baseHomePrice": 1100,
      "baseDeskPrice": 600,
      "deliveryEnabled": true,
      "deskEnabled": true,
      "overridden": false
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
      "homePrice": 750,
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

### duplicateDeliveryFeeGroup

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "mutation ($groupId: String!, $name: String!) { duplicateDeliveryFeeGroup(groupId: $groupId, name: $name) { id name carrierId chargeOverweight overweightAllowanceKg overweightRate isPlatformDefault } }",
  "variables": {
    "groupId": "<GROUP_EVIDENCE>",
    "name": "Second copy"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"c9-JHrKU9HB8BU3eaJNxpxd3ucp9N4"

{
  "data": {
    "duplicateDeliveryFeeGroup": {
      "id": "<GROUP_COPY_SECOND>",
      "name": "Second copy",
      "carrierId": null,
      "chargeOverweight": true,
      "overweightAllowanceKg": 5,
      "overweightRate": 50,
      "isPlatformDefault": false
    }
  }
}
```

### POST /delivery-fees/:id/duplicate with an empty name: 400

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_EVIDENCE>/duplicate
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": ""
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"af-/o56V/nBZsL90p7FKfKwCD/hj6M"

{
  "statusCode": 400,
  "code": "delivery-pricing.invalid-input",
  "message": "Some of the delivery pricing details are not valid.",
  "path": "/delivery-fees/<GROUP_EVIDENCE>/duplicate"
}
```

