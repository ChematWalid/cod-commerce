# PATCH /catalog/products/:id (becomes)

A product whose options change while one has stock. Needs `catalog.products.edit`, as any change of a product; the numbers also `inventory.stock.view`. `becomes` names what an old option is now: it stays the same variant, with its stock, orders and parcels.

### 40 in stock: refused, with what the old option can become

```http
PATCH http://127.0.0.1:23100/catalog/products/101
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "optionGroups": [
    {
      "name": "Size",
      "values": [
        "S",
        "M",
        "L"
      ]
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"191-oFaDXw4PplwdSbyIChDKJGEiAIk"
date: Sat, 02 Jan 2027 14:42:16 GMT

{
  "statusCode": 409,
  "code": "catalog.option-has-stock",
  "message": "This option still has stock. Hide it for now, and remove it once nothing of it is left: in stock, in an order or with the delivery company.",
  "path": "/catalog/products/101",
  "inTheWay": [
    {
      "variantId": "137",
      "name": "Synthetic polo",
      "units": [
        {
          "kind": "on-shelf",
          "count": 40
        }
      ]
    }
  ],
  "newOptions": {
    "combinations": [
      [
        "S"
      ],
      [
        "M"
      ],
      [
        "L"
      ]
    ],
    "areCounted": true
  }
}
```

### Deleting the product: refused too

```http
DELETE http://127.0.0.1:23100/catalog/products/101
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"157-Uq0rREXeeSOhHGRPisXidgs4sns"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "statusCode": 409,
  "code": "catalog.product-has-stock",
  "message": "This product still has stock. Make it a draft for now, and delete it once nothing of it is left: in stock, in an order or with the delivery company.",
  "path": "/catalog/products/101",
  "inTheWay": [
    {
      "variantId": "137",
      "name": "Synthetic polo",
      "units": [
        {
          "kind": "on-shelf",
          "count": 40
        }
      ]
    }
  ]
}
```

### It is the S now

```http
PATCH http://127.0.0.1:23100/catalog/products/101
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "optionGroups": [
    {
      "name": "Size",
      "values": [
        "S",
        "M",
        "L"
      ]
    }
  ],
  "becomes": [
    {
      "variantId": "137",
      "optionValues": [
        "S"
      ]
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"577-MmJP0I/vNiJhfNKweOW8vrbscoc"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "product": {
    "id": "101",
    "title": "Synthetic polo",
    "slug": "synthetic-polo",
    "description": null,
    "status": "active",
    "type": "physical",
    "oldPrice": null,
    "weight": null,
    "width": null,
    "height": null,
    "length": null,
    "brandId": null,
    "label": null,
    "cardCaption": null,
    "metaTitle": null,
    "metaDescription": null,
    "price": 2500,
    "sku": null,
    "barcode": null,
    "optionGroups": [
      {
        "id": "27",
        "name": "Size",
        "values": [
          {
            "id": "62",
            "name": "S"
          },
          {
            "id": "63",
            "name": "M"
          },
          {
            "id": "64",
            "name": "L"
          }
        ]
      }
    ],
    "createdAt": "2027-01-02T14:42:14.583Z",
    "updatedAt": "2027-01-02T14:42:17.157Z",
    "soldOut": false,
    "countedFromStock": true,
    "tagIds": [],
    "highlightIds": [],
    "collectionIds": [],
    "settings": {
      "nameInDelivery": null,
      "isFragile": false,
      "allowParcelOpening": false,
      "allowOutOfStockOrders": true,
      "soldOut": false,
      "quantityRules": {
        "enabled": false,
        "min": 1,
        "step": 1
      },
      "orderManagerIds": [],
      "customAttributes": []
    },
    "featuredAsset": null,
    "assets": [],
    "variants": [
      {
        "id": "137",
        "name": "Synthetic polo - S",
        "sku": "",
        "price": 2500,
        "oldPrice": null,
        "barcode": null,
        "isHidden": false,
        "optionValues": [
          "S"
        ],
        "featuredAsset": null,
        "soldOut": false
      },
      {
        "id": "144",
        "name": "Synthetic polo - M",
        "sku": "",
        "price": 2500,
        "oldPrice": null,
        "barcode": null,
        "isHidden": false,
        "optionValues": [
          "M"
        ],
        "featuredAsset": null,
        "soldOut": true
      },
      {
        "id": "145",
        "name": "Synthetic polo - L",
        "sku": "",
        "price": 2500,
        "oldPrice": null,
        "barcode": null,
        "isHidden": false,
        "optionValues": [
          "L"
        ],
        "featuredAsset": null,
        "soldOut": true
      }
    ]
  },
  "warnings": []
}
```

### The stock: 40 at 900 under S, the others at 0

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20polo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5a0-PxmWCFmqJczBgHC294WnYGDXkwA"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "101",
      "title": "Synthetic polo",
      "variants": [
        {
          "id": "<ITEM_POLO>",
          "variantId": "137",
          "onHand": 40,
          "allocated": 0,
          "sellable": 40,
          "damaged": 0,
          "lowQuantity": null,
          "price": 900,
          "productId": "101",
          "name": "Synthetic polo - S",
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
              "quantity": 40
            },
            {
              "locationId": "265127206454296576",
              "name": "Oran depot",
              "quantity": 0
            }
          ]
        },
        {
          "id": "265127564958236672",
          "variantId": "144",
          "onHand": 0,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "productId": "101",
          "name": "Synthetic polo - M",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": true,
          "isRemoved": false,
          "hasOtherOptions": true,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 0
            },
            {
              "locationId": "265127206454296576",
              "name": "Oran depot",
              "quantity": 0
            }
          ]
        },
        {
          "id": "265127565016956928",
          "variantId": "145",
          "onHand": 0,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "productId": "101",
          "name": "Synthetic polo - L",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": true,
          "isRemoved": false,
          "hasOtherOptions": true,
          "places": [
            {
              "locationId": "<STORE_DEMO>",
              "name": "Demo Store",
              "quantity": 0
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
    "startCursor": "101",
    "endCursor": "101",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Nothing moved

```http
GET http://127.0.0.1:23100/inventory/history?variantId=137
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"299-72CTbACcf9URtwNNt1SJtykjoN0"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "items": [
    {
      "id": "265127554392784896",
      "storeId": "<STORE_DEMO>",
      "productId": "101",
      "variantId": "137",
      "packagingId": null,
      "itemName": "Synthetic polo",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "arrivedUnits": 40,
      "recordedAt": "2027-01-02T14:42:14.799Z",
      "quantity": 40,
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
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T14:42:14.799Z_265127554392784896",
    "endCursor": "2027-01-02T14:42:14.799Z_265127554392784896",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Two old options never become one

```http
PATCH http://127.0.0.1:23100/catalog/products/103
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "optionGroups": [
    {
      "name": "Size",
      "values": [
        "One size"
      ]
    }
  ],
  "becomes": [
    {
      "variantId": "139",
      "optionValues": [
        "One size"
      ]
    },
    {
      "variantId": "141",
      "optionValues": [
        "One size"
      ]
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"c5-RbOa/ya5qhpQL5F7qBD7sh1q0kI"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "statusCode": 409,
  "code": "catalog.option-taken",
  "message": "Two options can't become one: choose another one, or use “Move to another option” in the stock first.",
  "path": "/catalog/products/103"
}
```

### Another business: 404

```http
PATCH http://127.0.0.1:23100/catalog/products/101
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "optionGroups": [
    {
      "name": "Size",
      "values": [
        "S",
        "M",
        "L"
      ]
    }
  ],
  "becomes": [
    {
      "variantId": "137",
      "optionValues": [
        "S"
      ]
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"73-9ORKVOwh6A6Qaf9m+8+QRDXpy3o"
date: Sat, 02 Jan 2027 14:42:17 GMT

{
  "statusCode": 404,
  "code": "catalog.product-not-found",
  "message": "Product not found.",
  "path": "/catalog/products/101"
}
```

