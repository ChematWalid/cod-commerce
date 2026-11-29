# Admin API abandonedCheckouts

The merchant's page of abandoned checkouts (D3468): `orders.view` on the store, rows only where the caller also holds `orders.view-all`, newest first by creation, a keyset cursor like `codOrders`; converted rows are left out. A store of another business is refused with `FORBIDDEN`. Placing the order from the same device and phone turns the row converted inside the intake transaction (`markConverted`, D3466).

### The Arabic store's page after the two sends: one row, with the edited name

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $first: Int) { abandonedCheckouts(storeId: $storeId, first: $first) { items { storeId status phoneE164 customerName wilayaCode communeOns address stopdesk items { variantId quantity } } nextCursor } }",
  "variables": {
    "storeId": "<STORE_DEMO>",
    "first": 50
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"12c-qa0gCNEFsYRuDoqm8nEeJo0DMRc"
date: Sun, 29 Nov 2026 11:25:17 GMT

{
  "data": {
    "abandonedCheckouts": {
      "items": [
        {
          "storeId": "<STORE_DEMO>",
          "status": "abandoned",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer Edited",
          "wilayaCode": "16",
          "communeOns": 1601,
          "address": "Rue de test 1",
          "stopdesk": false,
          "items": [
            {
              "variantId": "35",
              "quantity": 1
            }
          ]
        }
      ],
      "nextCursor": null
    }
  }
}
```

### The other business's owner reading the page on their own store: nothing of the Arabic store

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_SECOND>

{
  "query": "query ($storeId: String, $first: Int) { abandonedCheckouts(storeId: $storeId, first: $first) { items { storeId status phoneE164 customerName wilayaCode communeOns address stopdesk items { variantId quantity } } nextCursor } }",
  "variables": {
    "first": 50
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"3f-ML3I7QkaFzv8tweL7XsARMkwUDI"
date: Sun, 29 Nov 2026 11:25:18 GMT

{
  "data": {
    "abandonedCheckouts": {
      "items": [],
      "nextCursor": null
    }
  }
}
```

### The Arabic store's owner naming the other business's store: FORBIDDEN

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $first: Int) { abandonedCheckouts(storeId: $storeId, first: $first) { items { storeId status phoneE164 customerName wilayaCode communeOns address stopdesk items { variantId quantity } } nextCursor } }",
  "variables": {
    "storeId": "<STORE_SECOND>",
    "first": 50
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"c4-G8pvEmHuL30lvzTLt+vTgr1C8TU"
date: Sun, 29 Nov 2026 11:25:18 GMT

{
  "errors": [
    {
      "message": "You are not currently authorized to perform this action",
      "locations": [
        {
          "line": 1,
          "column": 41
        }
      ],
      "path": [
        "abandonedCheckouts"
      ],
      "extensions": {
        "code": "FORBIDDEN"
      }
    }
  ],
  "data": null
}
```

### After the buyer placed order #00000001 from the same device and phone (through the relay, 201): the row is converted and left out

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $first: Int) { abandonedCheckouts(storeId: $storeId, first: $first) { items { storeId status phoneE164 customerName wilayaCode communeOns address stopdesk items { variantId quantity } } nextCursor } }",
  "variables": {
    "storeId": "<STORE_DEMO>",
    "first": 50
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"3f-ML3I7QkaFzv8tweL7XsARMkwUDI"
date: Sun, 29 Nov 2026 11:25:19 GMT

{
  "data": {
    "abandonedCheckouts": {
      "items": [],
      "nextCursor": null
    }
  }
}
```

