# POST /inventory/:id/move-to-option

Moves units to another option of the same product, at the same location. Needs `inventory.stock.adjust`; the prices in a refusal also `inventory.buy-prices`.

### 15 of the 40 S are M

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e8de1320-7c54-41ea-a33d-896587614eb4

{
  "toVariantId": "140",
  "quantity": 15
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 14:42:18 GMT
```

### The same request again: moved once

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e8de1320-7c54-41ea-a33d-896587614eb4

{
  "toVariantId": "140",
  "quantity": 15
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 14:42:18 GMT
```

### S 25, M 15 at the same price: no loss and no purchase

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20gilet
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5ab-mW5XcPdbNJJrdjnBd6zSK5hy6WU"
date: Sat, 02 Jan 2027 14:42:18 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "103",
      "title": "Synthetic gilet",
      "variants": [
        {
          "id": "<ITEM_SMALL>",
          "variantId": "139",
          "onHand": 25,
          "allocated": 0,
          "sellable": 25,
          "damaged": 0,
          "lowQuantity": null,
          "price": 900,
          "productId": "103",
          "name": "Synthetic gilet - S",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false,
          "isRemoved": false,
          "hasOtherOptions": true,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 25
            },
            {
              "locationId": "265127206454296576",
              "name": "Oran depot",
              "quantity": 0
            }
          ]
        },
        {
          "id": "<ITEM_MEDIUM>",
          "variantId": "140",
          "onHand": 15,
          "allocated": 0,
          "sellable": 15,
          "damaged": 0,
          "lowQuantity": null,
          "price": 900,
          "productId": "103",
          "name": "Synthetic gilet - M",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false,
          "isRemoved": false,
          "hasOtherOptions": true,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 15
            },
            {
              "locationId": "265127206454296576",
              "name": "Oran depot",
              "quantity": 0
            }
          ]
        },
        {
          "id": "<ITEM_LARGE>",
          "variantId": "141",
          "onHand": 10,
          "allocated": 0,
          "sellable": 10,
          "damaged": 0,
          "lowQuantity": null,
          "price": 1000,
          "productId": "103",
          "name": "Synthetic gilet - L",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false,
          "isRemoved": false,
          "hasOtherOptions": true,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 10
            },
            {
              "locationId": "265127206454296576",
              "name": "Oran depot",
              "quantity": 0
            }
          ]
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "103",
    "endCursor": "103",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Its movement names the other option

```http
GET http://127.0.0.1:23100/inventory/history?variantId=140&limit=1
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b6-DA/IjSjgw8HxRChJEADg0bOPp1c"
date: Sat, 02 Jan 2027 14:42:18 GMT

{
  "items": [
    {
      "id": "265127567835529217",
      "storeId": "<STORE_DEMO>",
      "productId": "103",
      "variantId": "140",
      "packagingId": null,
      "itemName": "Synthetic gilet - M",
      "itemSku": "",
      "kind": "units",
      "reason": "moved_to_option",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T14:42:17.992Z",
      "quantity": 15,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Demo Store",
        "transfer": null,
        "closed": null
      },
      "otherOption": "Synthetic gilet - S",
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T14:42:17.992Z_265127567835529217",
    "endCursor": "2027-01-02T14:42:17.992Z_265127567835529217",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### Two buy prices: refused

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 47f0fe5e-94b6-445c-8bbc-0d73acaebb6e

{
  "toVariantId": "141",
  "quantity": 5
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"10f-bJvJMLKq9ZcQwZq1jwhs7J4b8Qk"
date: Sat, 02 Jan 2027 14:42:18 GMT

{
  "statusCode": 409,
  "code": "inventory.option-prices-differ",
  "message": "The two options have different buy prices, and moving would change the value of your stock. Set one buy price for both first; that also changes the value of your stock.",
  "prices": {
    "from": 900,
    "to": 1000
  }
}
```

### An option of another product: 404

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dc3e492d-876a-4a2d-af0e-d02fc90adfd9

{
  "toVariantId": "137",
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Sat, 02 Jan 2027 14:42:18 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d0b20864-8740-4a43-891c-a11060eb10a2

{
  "toVariantId": "140",
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Sat, 02 Jan 2027 14:42:18 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member without inventory.buy-prices: no price in the refusal

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 500f922f-e4b7-471a-8083-bb5e3b2aae98

{
  "toVariantId": "141",
  "quantity": 5
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"ef-G6moXiNYoLTMebvrif6Uaz7FXdg"
date: Sat, 02 Jan 2027 14:42:19 GMT

{
  "statusCode": 409,
  "code": "inventory.option-prices-differ",
  "message": "The two options have different buy prices, and moving would change the value of your stock. Set one buy price for both first; that also changes the value of your stock."
}
```

### A member without inventory.stock.adjust: 403

```http
POST http://127.0.0.1:23100/inventory/<ITEM_SMALL>/move-to-option
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 437643ac-dab9-4b55-ad3f-d1823baf77bb

{
  "toVariantId": "140",
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"96-3K0zW1wZTatwR/rvPqpkjtly520"
date: Sat, 02 Jan 2027 14:42:20 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T14:42:20.224Z",
  "path": "/inventory/<ITEM_SMALL>/move-to-option"
}
```

