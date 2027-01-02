# GET /inventory/history?locationId=

The movements at one location, with both ends of a transfer and the closed location a unit was meant for.

### At the depot

```http
GET http://127.0.0.1:23100/inventory/history?locationId=264925159498977280
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"885-xmHKnsrjgSboi2ucEXvAcgP4x4w"
date: Sat, 02 Jan 2027 01:22:03 GMT

{
  "items": [
    {
      "id": "264926174822535168",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:22:02.168Z",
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
      "id": "264926174507962368",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:22:02.093Z",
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
      "id": "264925204252196864",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:10.766Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925190364860416",
        "orderNumber": "#00000002",
        "parcelId": "264925202285072385",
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
      "id": "264925166310526976",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:18:01.716Z",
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
    "startCursor": "2027-01-02T01:22:02.168Z_264926174822535168",
    "endCursor": "2027-01-02T01:18:01.716Z_264925166310526976",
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
etag: W/"1eab-k+cf2PjBH5bmaGT05tmThGOpiW8"
date: Sat, 02 Jan 2027 01:22:03 GMT

{
  "items": [
    {
      "id": "264926174839312384",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "damaged",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:22:02.172Z",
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
      "id": "264926174822535168",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "damaged",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:22:02.168Z",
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
      "id": "264926174507962368",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:22:02.093Z",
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
      "id": "264926166186459136",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:22:00.109Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925192373932032",
        "orderNumber": "#00000003",
        "parcelId": "264926165146275841",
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
      "id": "264925223193673728",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:15.282Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925221918609408",
        "orderNumber": "#00000004",
        "parcelId": "264925222493229057",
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
      "id": "264925216981913600",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "return_restocked",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:18:13.801Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925188565504000",
        "orderNumber": "#00000001",
        "parcelId": "264925193007271937",
        "returnId": "264925215589400576"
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
      "id": "264925211676119040",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:18:12.533Z",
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
      "id": "264925211667730432",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:12.533Z",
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
      "id": "264925204252196864",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:10.766Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925190364860416",
        "orderNumber": "#00000002",
        "parcelId": "264925202285072385",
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
      "id": "264925193930014720",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:08.305Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925188565504000",
        "orderNumber": "#00000001",
        "parcelId": "264925193007271937",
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
      "id": "264925166608322560",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:18:01.787Z",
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
      "id": "264925166595739648",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:01.787Z",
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
      "id": "264925166310526976",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:18:01.716Z",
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
      "id": "264925166297944064",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "transfer",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:01.716Z",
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
      "id": "264925158681088000",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "packagingId": null,
      "itemName": "Synthetic linen bag - Red",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T01:17:59.901Z",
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
    "startCursor": "2027-01-02T01:22:02.172Z_264926174839312384",
    "endCursor": "2027-01-02T01:17:59.901Z_264925158681088000",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business names the location: nothing

```http
GET http://127.0.0.1:23100/inventory/history?locationId=264925159498977280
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

