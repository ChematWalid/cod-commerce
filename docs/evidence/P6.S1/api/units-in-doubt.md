# GET /inventory, a product with a unit in doubt

`inDoubt` names the units off the shelf that the carrier may have. Whoever finds them counts them too.

### One unit, and its order

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20lamp
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b9-VxDp59Ayk2HoKdY77T5+2XXakv8"
date: Fri, 01 Jan 2027 13:03:03 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "82",
      "title": "Synthetic lamp",
      "variants": [
        {
          "id": "264739925549649920",
          "variantId": "116",
          "onHand": 4,
          "allocated": 0,
          "sellable": 4,
          "damaged": 0,
          "lowQuantity": 2,
          "price": 900,
          "name": "Synthetic lamp",
          "sku": "",
          "atCarrier": 1,
          "isLow": false,
          "isOut": false,
          "inDoubt": [
            {
              "units": 1,
              "orderNumber": "#00000018"
            }
          ]
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "82",
    "endCursor": "82",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

