# GET /inventory/order-costs/missing, shelf and packaging

What was lost on the shelf and the packaging without a buy price, beside the past orders; with days, only what the profit of those days counts as free. Needs `inventory.buy-prices`.

### Three stolen belts and four damaged boxes

```http
GET http://127.0.0.1:23100/inventory/order-costs/missing?from=2027-01-02&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"361-I2ddirJr3BJ15o3hmUcMMwGvJRY"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "variantId": "81",
      "productId": "53",
      "sku": "",
      "title": "Synthetic belt",
      "name": "Synthetic belt",
      "orders": 0,
      "units": 0,
      "lostUnits": 3,
      "missing": 1,
      "isCounted": true,
      "price": null,
      "storeName": "Demo Store",
      "isStoreArchived": false,
      "mayFill": true
    },
    {
      "storeId": "<STORE_DEMO>",
      "variantId": "80",
      "productId": "52",
      "sku": "",
      "title": "Synthetic scarf",
      "name": "Synthetic scarf",
      "orders": 1,
      "units": 1,
      "lostUnits": 0,
      "missing": 1,
      "isCounted": false,
      "price": null,
      "storeName": "Demo Store",
      "isStoreArchived": false,
      "mayFill": true
    }
  ],
  "packagings": [
    {
      "storeId": "<STORE_DEMO>",
      "packagingId": "265049921621590016",
      "name": "Synthetic small box",
      "orders": 0,
      "lostUnits": 4,
      "missing": 1,
      "price": null,
      "storeName": "Demo Store",
      "isStoreArchived": false,
      "mayFill": true
    }
  ],
  "pageInfo": {
    "startCursor": "81",
    "endCursor": "80",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

