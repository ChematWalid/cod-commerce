# GET /inventory/packages

The store's packaging and where its pieces are. Needs `inventory.packaging.view`; the price also needs `inventory.buy-prices`.

### Three sent, of which one came back, one is on its way and one is with its buyer; two damaged by hand

```http
GET http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"295-6ngVPJ//JruhLcnahxABCRSPwbI"
date: Sat, 02 Jan 2027 01:21:58 GMT

{
  "packages": [
    {
      "id": "264925173189185536",
      "name": "Synthetic carton box",
      "isArchived": false,
      "available": 46,
      "damaged": 2,
      "lowQuantity": 5,
      "isLow": false,
      "transit": 1,
      "delivered": 1,
      "products": [
        {
          "id": "45",
          "name": "Synthetic linen bag"
        }
      ],
      "price": 60
    },
    {
      "id": "264925173864468480",
      "name": "علبة هدايا صغيرة",
      "isArchived": false,
      "available": 3,
      "damaged": 0,
      "lowQuantity": 10,
      "isLow": true,
      "transit": 0,
      "delivered": 0,
      "products": [],
      "price": null
    },
    {
      "id": "264925174275510272",
      "name": "Synthetic paper bag",
      "isArchived": true,
      "available": 40,
      "damaged": 0,
      "lowQuantity": null,
      "isLow": false,
      "transit": 0,
      "delivered": 0,
      "products": [
        {
          "id": "45",
          "name": "Synthetic linen bag"
        }
      ],
      "price": 15
    }
  ]
}
```

### Without inventory.buy-prices: no price

```http
GET http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"272-9BGeX62NjLMCxLW6Y/vvf7j6ug0"
date: Sat, 02 Jan 2027 01:21:59 GMT

{
  "packages": [
    {
      "id": "264925173189185536",
      "name": "Synthetic carton box",
      "isArchived": false,
      "available": 46,
      "damaged": 2,
      "lowQuantity": 5,
      "isLow": false,
      "transit": 1,
      "delivered": 1,
      "products": [
        {
          "id": "45",
          "name": "Synthetic linen bag"
        }
      ]
    },
    {
      "id": "264925173864468480",
      "name": "علبة هدايا صغيرة",
      "isArchived": false,
      "available": 3,
      "damaged": 0,
      "lowQuantity": 10,
      "isLow": true,
      "transit": 0,
      "delivered": 0,
      "products": []
    },
    {
      "id": "264925174275510272",
      "name": "Synthetic paper bag",
      "isArchived": true,
      "available": 40,
      "damaged": 0,
      "lowQuantity": null,
      "isLow": false,
      "transit": 0,
      "delivered": 0,
      "products": [
        {
          "id": "45",
          "name": "Synthetic linen bag"
        }
      ]
    }
  ]
}
```

### A member without the key: 403

```http
GET http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7d-/NHub2aG9C//4UXyBvqbKDxwd88"
date: Sat, 02 Jan 2027 01:21:59 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:21:59.668Z",
  "path": "/inventory/packages"
}
```

### Another business sees none of it

```http
GET http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"f-VFAmlgerHMOlLrCN5OiEivir+FA"
date: Sat, 02 Jan 2027 01:21:59 GMT

{
  "packages": []
}
```

