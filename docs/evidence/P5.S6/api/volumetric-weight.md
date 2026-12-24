# POST /orders/quote with ZR Express's volumetric weight

The carrier bills the larger of the real and the volumetric weight. A pricing option that charges overweight and names the account counts it once the account has a volumetric allowance.

### The product measures 30 x 30 x 40 cm

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation ($id: ID!, $input: UpdateCatalogProductInput!) { updateCatalogProduct(id: $id, input: $input) { product { id } } }",
  "variables": {
    "id": "41",
    "input": {
      "width": 30,
      "height": 30,
      "length": 40
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"3a-OAnkUnZ3RrAg/juvV+if4UeiegA"
date: Thu, 24 Dec 2026 13:27:36 GMT

{
  "data": {
    "updateCatalogProduct": {
      "product": {
        "id": "41"
      }
    }
  }
}
```

### A pricing option that charges 50 DZD per kilogram over 5 kg

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation … createDeliveryFeeGroup",
  "variables": {
    "input": {
      "name": "Prix ZR",
      "carrierId": "<ACCOUNT_ZR>",
      "chargeOverweight": true,
      "overweightAllowanceKg": 5,
      "overweightRate": 50,
      "rates": "one row per wilaya, at the default prices"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"72-WbikHmJ74mDalYdz5EIMYiTMBdQ"
date: Thu, 24 Dec 2026 13:27:36 GMT

{
  "data": {
    "createDeliveryFeeGroup": {
      "id": "<GROUP>",
      "name": "Prix ZR",
      "carrierId": "<ACCOUNT_ZR>"
    }
  }
}
```

### The store uses it

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId defaultDeliveryFeeGroupId } }",
  "variables": {
    "id": "<STORE_DEMO>",
    "input": {
      "defaultDeliveryFeeGroupId": "<GROUP>"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"7e-5Ny2uzc6BSBBnEJUYTOOH9SN3I8"
date: Thu, 24 Dec 2026 13:28:01 GMT

{
  "data": {
    "updateStore": {
      "id": "<STORE_DEMO>",
      "defaultCarrierId": null,
      "defaultDeliveryFeeGroupId": "<GROUP>"
    }
  }
}
```

### Without an allowance on the account: the delivery price alone

```http
POST http://127.0.0.1:23100/orders/quote
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Nour Belaid",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5c-R6+Ohaxa58z3WV91JOEXN0+zyZM"

{
  "total": 3650,
  "shipping": 450,
  "discounts": 0,
  "unavailableVariantIds": [],
  "deliveryPriced": true
}
```

### The account gets a volumetric allowance of 5 kg

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_ZR>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "volumetricAllowance": 5
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2a1-1GehHNvLFl/NWwXcZPcTqwyApNw"

{
  "id": "<ACCOUNT_ZR>",
  "system": "zr-express",
  "name": "ZR Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": "2026-12-24T13:28:00.063Z",
    "problem": null,
    "pending": false
  },
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "overweightAllowanceKg": null,
  "overweightRate": null,
  "volumetricAllowance": 5,
  "refundRates": {
    "home": null,
    "desk": null
  },
  "assignee": null,
  "config": {},
  "credentials": {
    "tenantId": {
      "isSet": true,
      "last4": null
    },
    "apiKey": {
      "isSet": true,
      "last4": "-key"
    },
    "webhookSecret": {
      "isSet": true,
      "last4": "LXM2"
    }
  },
  "webhookKey": "<WEBHOOK_KEY_ZR>",
  "createdAt": "2026-12-24T13:27:22.981Z",
  "updatedAt": "2026-12-24T13:28:02.050Z"
}
```

### The same quote: 150 DZD more

```http
POST http://127.0.0.1:23100/orders/quote
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Nour Belaid",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5c-n2zgvIr3tuzYce1CXFmTB8vUkQg"

{
  "total": 3800,
  "shipping": 600,
  "discounts": 0,
  "unavailableVariantIds": [],
  "deliveryPriced": true
}
```

