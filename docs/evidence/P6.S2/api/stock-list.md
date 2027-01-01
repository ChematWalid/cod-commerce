# GET /inventory

A size says its units at each location (`places`) to a member with `inventory.locations.view`, once the store has two open ones.

### With the locations

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20linen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"449-BJ7c7HmLji1MzpTYEeKVE/E7Jw4"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic linen bag",
      "variants": [
        {
          "id": "263626028071522304",
          "variantId": "73",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 1,
          "lowQuantity": null,
          "price": null,
          "name": "Synthetic linen bag - Red",
          "sku": "",
          "atCarrier": 2,
          "isLow": false,
          "isOut": false,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 11
            },
            {
              "locationId": "263626029178818560",
              "name": "Oran depot",
              "quantity": 8
            },
            {
              "locationId": "263626029711495168",
              "name": "محل باب الوادي",
              "quantity": 0
            }
          ]
        },
        {
          "id": "263626028188962816",
          "variantId": "74",
          "onHand": 10,
          "allocated": 0,
          "sellable": 10,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "Synthetic linen bag - Blue",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 7
            },
            {
              "locationId": "263626029178818560",
              "name": "Oran depot",
              "quantity": 0
            },
            {
              "locationId": "263626029711495168",
              "name": "محل باب الوادي",
              "quantity": 3
            }
          ]
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "45",
    "endCursor": "45",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Without inventory.locations.view: no places

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20linen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"25a-7QGRcVDbwXZAHpAo++rAIY2anHo"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic linen bag",
      "variants": [
        {
          "id": "263626028071522304",
          "variantId": "73",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 1,
          "lowQuantity": null,
          "name": "Synthetic linen bag - Red",
          "sku": "",
          "atCarrier": 2,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263626028188962816",
          "variantId": "74",
          "onHand": 10,
          "allocated": 0,
          "sellable": 10,
          "damaged": 0,
          "lowQuantity": null,
          "name": "Synthetic linen bag - Blue",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "45",
    "endCursor": "45",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business sees none of it

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20linen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

