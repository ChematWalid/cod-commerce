# Business B's pricing option on the new routes

A's owner names B's option id on adjust, duplicate, export and import (REST), and on adjust (GraphQL): 404 `delivery-pricing.not-found` on each, nothing written, B's option and list unchanged (ADR 0002).

### POST /delivery-fees/:id/adjust (B's option, A's session)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/adjust
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "provinceCodes": [
    "01"
  ],
  "kind": "amount",
  "value": 100,
  "home": true,
  "desk": false
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8e-lqPWVUu7pTRia0zjjKllcU/RDlw"

{
  "statusCode": 404,
  "code": "delivery-pricing.not-found",
  "message": "Pricing option not found.",
  "path": "/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/adjust"
}
```

### POST /delivery-fees/:id/duplicate (B's option)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/duplicate
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Stolen copy"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"91-RYkqVAeHJbJeUI3sEmkJtlT1cUs"

{
  "statusCode": 404,
  "code": "delivery-pricing.not-found",
  "message": "Pricing option not found.",
  "path": "/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/duplicate"
}
```

### GET /delivery-fees/:id/export (B's option)

```http
GET http://127.0.0.1:23100/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8e-OnSndB66JIs+vSoMPlsIEzbKPgA"

{
  "statusCode": 404,
  "code": "delivery-pricing.not-found",
  "message": "Pricing option not found.",
  "path": "/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/export"
}
```

### POST /delivery-fees/:id/import?dryRun=false (B's option)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/import?dryRun=false
Content-Type: text/csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled
wilaya,05,,880,400,true,true
… 2 of 127 lines shown

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8e-uR9TjZ5bhExbGU1/XEAG2luWgSo"

{
  "statusCode": 404,
  "code": "delivery-pricing.not-found",
  "message": "Pricing option not found.",
  "path": "/delivery-fees/<GROUP_B_PLATFORM_DEFAULT>/import"
}
```

### adjustDeliveryFeeGroupPrices (B's option)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "mutation ($groupId: String!, $input: DeliveryFeePriceAdjustmentInput!) { adjustDeliveryFeeGroupPrices(groupId: $groupId, input: $input) { id } }",
  "variables": {
    "groupId": "<GROUP_B_PLATFORM_DEFAULT>",
    "input": {
      "provinceCodes": [
        "01"
      ],
      "kind": "amount",
      "value": 100,
      "home": true,
      "desk": false
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"c1-aANK5GjM4oF1FZFLQt/qVb1lchw"

{
  "errors": [
    {
      "message": "Pricing option not found.",
      "locations": [
        {
          "line": 1,
          "column": 74
        }
      ],
      "path": [
        "adjustDeliveryFeeGroupPrices"
      ],
      "extensions": {
        "code": "delivery-pricing.not-found"
      }
    }
  ],
  "data": null
}
```

