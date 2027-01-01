# GET /inventory/history?locationId=

The movements at one location, with both ends of a transfer and the closed location a unit was meant for.

### At the depot

```http
GET http://127.0.0.1:23100/inventory/history?locationId=263626029178818560
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"839-Y7FH1drzK8MNIz51JT1Qb72+nZs"
date: Tue, 29 Dec 2026 11:18:18 GMT

{
  "items": [
    {
      "id": "263626671523893248",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:18:16.438Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626670945079296",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:18:16.300Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626061126828032",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:50.908Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "263626048359370752",
        "orderNumber": "#00000002",
        "parcelId": "263626060401217537",
        "returnId": null
      },
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626037496123392",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:45.274Z",
      "quantity": 8,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": {
          "from": "Demo Store",
          "to": "Oran depot"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T11:18:16.438Z_263626671523893248",
    "endCursor": "2026-12-29T11:15:45.274Z_263626037496123392",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### The redirected unit names the closed location

```http
GET http://127.0.0.1:23100/inventory/history?variantId=73
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b7b-3zDsHMff58AdsSbwP4OKCYljqQg"
date: Tue, 29 Dec 2026 11:18:18 GMT

{
  "items": [
    {
      "id": "263626671536476160",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "damaged",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:18:16.441Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626671523893248",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:18:16.438Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626670945079296",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:18:16.300Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626662392889344",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:18:14.261Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "263626050255196160",
        "orderNumber": "#00000003",
        "parcelId": "263626661457563649",
        "returnId": null
      },
      "location": {
        "name": "Demo Store",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626076050165760",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "return_restocked",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:54.466Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "263626046425796608",
        "orderNumber": "#00000001",
        "parcelId": "263626050922090497",
        "returnId": "263626074120781824"
      },
      "location": {
        "name": "Demo Store",
        "transfer": null,
        "closed": "Old transit hub"
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626069729349632",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:52.959Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Demo Store",
        "transfer": {
          "from": "Old transit hub",
          "to": "Demo Store"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626069720961024",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:52.957Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Old transit hub",
        "transfer": {
          "from": "Old transit hub",
          "to": "Demo Store"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626061126828032",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:50.908Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "263626048359370752",
        "orderNumber": "#00000002",
        "parcelId": "263626060401217537",
        "returnId": null
      },
      "location": {
        "name": "Oran depot",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626051937107968",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:48.717Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "263626046425796608",
        "orderNumber": "#00000001",
        "parcelId": "263626050922090497",
        "returnId": null
      },
      "location": {
        "name": "Old transit hub",
        "transfer": null,
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626037848444928",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:45.358Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Old transit hub",
        "transfer": {
          "from": "Demo Store",
          "to": "Old transit hub"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626037835862016",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:45.355Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Demo Store",
        "transfer": {
          "from": "Demo Store",
          "to": "Old transit hub"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626037496123392",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:45.274Z",
      "quantity": 8,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Oran depot",
        "transfer": {
          "from": "Demo Store",
          "to": "Oran depot"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626037483540480",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T11:15:45.271Z",
      "quantity": 8,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "location": {
        "name": "Demo Store",
        "transfer": {
          "from": "Demo Store",
          "to": "Oran depot"
        },
        "closed": null
      },
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263626028100882432",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T11:15:43.034Z",
      "quantity": 20,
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
      "price": null,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T11:18:16.441Z_263626671536476160",
    "endCursor": "2026-12-29T11:15:43.034Z_263626028100882432",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business names the location: nothing

```http
GET http://127.0.0.1:23100/inventory/history?locationId=263626029178818560
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"
date: Tue, 29 Dec 2026 11:18:18 GMT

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

