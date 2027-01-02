# GET /inventory

A size says its units at each location (`places`) to a member with `inventory.locations.view`, once the store has two open ones.

### With the locations

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20linen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"449-mylcoorc9FY9ZLovBKOnhyw0q10"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic linen bag",
      "variants": [
        {
          "id": "264925158647533568",
          "variantId": "73",
          "onHand": 18,
          "allocated": 0,
          "sellable": 18,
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
              "quantity": 10
            },
            {
              "locationId": "264925159498977280",
              "name": "Oran depot",
              "quantity": 8
            },
            {
              "locationId": "264925160056819712",
              "name": "محل باب الوادي",
              "quantity": 0
            }
          ]
        },
        {
          "id": "264925158748196864",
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
              "locationId": "264925159498977280",
              "name": "Oran depot",
              "quantity": 0
            },
            {
              "locationId": "264925160056819712",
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
etag: W/"25a-KxXimV7vWE4rlStrjeGAEttL7Eo"
date: Sat, 02 Jan 2027 01:22:03 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic linen bag",
      "variants": [
        {
          "id": "264925158647533568",
          "variantId": "73",
          "onHand": 18,
          "allocated": 0,
          "sellable": 18,
          "damaged": 1,
          "lowQuantity": null,
          "name": "Synthetic linen bag - Red",
          "sku": "",
          "atCarrier": 2,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "264925158748196864",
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
date: Sat, 02 Jan 2027 01:22:03 GMT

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

