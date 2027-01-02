# GET /inventory/history, with packaging

Packaging movements stand beside those of the goods for a member with `inventory.packaging.view`.

### The box beside the bag it left with

```http
GET http://127.0.0.1:23100/inventory/history?reasons=order_dispatched
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"cd7-s1MqZV3vgxzELcm0wYI6IFYJtpo"
date: Sat, 02 Jan 2027 01:21:58 GMT

{
  "items": [
    {
      "id": "264925223218839552",
      "storeId": "<STORE_DEMO>",
      "productId": null,
      "variantId": null,
      "packagingId": "264925173189185536",
      "itemName": "Synthetic carton box",
      "itemSku": null,
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:15.288Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925221918609408",
        "orderNumber": "#00000004",
        "parcelId": null,
        "returnId": null
      },
      "price": 60,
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
      "id": "264925204281556992",
      "storeId": "<STORE_DEMO>",
      "productId": null,
      "variantId": null,
      "packagingId": "264925173189185536",
      "itemName": "Synthetic carton box",
      "itemSku": null,
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:10.773Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925190364860416",
        "orderNumber": "#00000002",
        "parcelId": null,
        "returnId": null
      },
      "price": 60,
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
      "id": "264925193971957760",
      "storeId": "<STORE_DEMO>",
      "productId": null,
      "variantId": null,
      "packagingId": "264925173189185536",
      "itemName": "Synthetic carton box",
      "itemSku": null,
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T01:18:08.315Z",
      "quantity": 1,
      "member": null,
      "order": {
        "id": "264925188565504000",
        "orderNumber": "#00000001",
        "parcelId": null,
        "returnId": null
      },
      "price": 60,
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
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T01:18:15.288Z_264925223218839552",
    "endCursor": "2027-01-02T01:18:08.305Z_264925193930014720",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Without inventory.packaging.view: the goods only

```http
GET http://127.0.0.1:23100/inventory/history?reasons=order_dispatched
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5c7-ogukAXXRDF3DAD6ofZT/HFyRPQM"
date: Sat, 02 Jan 2027 01:21:59 GMT

{
  "items": [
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
      }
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
      }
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
      }
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T01:18:15.282Z_264925223193673728",
    "endCursor": "2027-01-02T01:18:08.305Z_264925193930014720",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

