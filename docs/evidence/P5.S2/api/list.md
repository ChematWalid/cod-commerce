# GET /orders/tracking

A keyset page, newest dispatch first.

### Late parcels only

```http
GET http://127.0.0.1:23100/orders/tracking?view=all&storeIds=<STORE_DEMO>&late=1
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"64f-pGM98sTfS8Q9PFLdLJ+LK+aI/fQ"

{
  "items": [
    {
      "id": "261385610390933504",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000006",
      "status": "Shipped",
      "customerName": "Yacine Haddad",
      "phoneE164": "+213555010005",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "total": 3700,
      "products": [
        {
          "label": "قميص كتان للدفع عند الاستلام - صغير",
          "quantity": 1
        }
      ],
      "carrier": {
        "name": "Centre courier",
        "system": "private-courier"
      },
      "trackingNumber": "#00000006",
      "trackingStatus": "in-transit",
      "rawTrackingStatus": null,
      "trackingStatusSince": "2026-12-19T06:53:33.061Z",
      "dispatchedAt": "2026-12-23T06:53:16.556Z",
      "late": true,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": {
        "id": "<LABEL>",
        "name": "زبون مهم",
        "color": "purple"
      }
    },
    {
      "id": "261385623829483520",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000009",
      "status": "Shipped",
      "customerName": "Rachid Ouali",
      "phoneE164": "+213555010008",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "total": 3700,
      "products": [
        {
          "label": "قميص كتان للدفع عند الاستلام - صغير",
          "quantity": 1
        }
      ],
      "carrier": {
        "name": "Centre courier",
        "system": "private-courier"
      },
      "trackingNumber": "#00000009",
      "trackingStatus": "suspended",
      "rawTrackingStatus": "Client injoignable",
      "trackingStatusSince": "2026-12-19T06:53:33.737Z",
      "dispatchedAt": "2026-12-23T06:53:16.550Z",
      "late": true,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIzVDA2OjUzOjE2LjU1NjAwMFoiLCIyNjEzODU2MTAzOTA5MzM1MDQiXQ",
    "endCursor": "WyIyMDI2LTEyLTIzVDA2OjUzOjE2LjU1MDAwMFoiLCIyNjEzODU2MjM4Mjk0ODM1MjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Delivered, awaiting payment

```http
GET http://127.0.0.1:23100/orders/tracking?view=delivered&storeIds=<STORE_DEMO>&payout=awaiting
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5ff-LB/TY07S6GHDDVkl7d/cJyaQQxQ"

{
  "items": [
    {
      "id": "261385586424680448",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000001",
      "status": "Delivered",
      "customerName": "Nour Belaid",
      "phoneE164": "+213555010000",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "total": 3700,
      "products": [
        {
          "label": "قميص كتان للدفع عند الاستلام - صغير",
          "quantity": 1
        }
      ],
      "carrier": {
        "name": "Centre courier",
        "system": "private-courier"
      },
      "trackingNumber": "#00000001",
      "trackingStatus": "delivered",
      "rawTrackingStatus": null,
      "trackingStatusSince": "2026-12-23T06:53:22.391Z",
      "dispatchedAt": "2026-12-23T06:53:16.761Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    },
    {
      "id": "261385596943994880",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000003",
      "status": "Delivered",
      "customerName": "Samia Kaci",
      "phoneE164": "+213555010002",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "total": 3700,
      "products": [
        {
          "label": "قميص كتان للدفع عند الاستلام - صغير",
          "quantity": 1
        }
      ],
      "carrier": {
        "name": "Centre courier",
        "system": "private-courier"
      },
      "trackingNumber": "#00000003",
      "trackingStatus": "delivered",
      "rawTrackingStatus": null,
      "trackingStatusSince": "2026-12-23T06:53:24.205Z",
      "dispatchedAt": "2026-12-23T06:53:16.759Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIzVDA2OjUzOjE2Ljc2MTAwMFoiLCIyNjEzODU1ODY0MjQ2ODA0NDgiXQ",
    "endCursor": "WyIyMDI2LTEyLTIzVDA2OjUzOjE2Ljc1OTAwMFoiLCIyNjEzODU1OTY5NDM5OTQ4ODAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### The other business's owner sees none of them

```http
GET http://127.0.0.1:23100/orders/tracking?view=all
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"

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

