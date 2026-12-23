# GET /orders/tracking

A keyset page, newest dispatch first.

### Late parcels only

```http
GET http://127.0.0.1:23100/orders/tracking?view=all&storeIds=<STORE_DEMO>&late=1
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"64f-gm5RL35NwrMKeoeYjhd5jUVhZpc"

{
  "items": [
    {
      "id": "261366993234432000",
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
      "trackingStatusSince": "2026-12-19T05:39:33.368Z",
      "dispatchedAt": "2026-12-23T05:39:21.853Z",
      "late": true,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    },
    {
      "id": "261366982127915008",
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
      "trackingStatusSince": "2026-12-19T05:39:32.522Z",
      "dispatchedAt": "2026-12-23T05:39:21.725Z",
      "late": true,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": {
        "id": "<LABEL>",
        "name": "زبون مهم",
        "color": "purple"
      }
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIzVDA1OjM5OjIxLjg1MzAwMFoiLCIyNjEzNjY5OTMyMzQ0MzIwMDAiXQ",
    "endCursor": "WyIyMDI2LTEyLTIzVDA1OjM5OjIxLjcyNTAwMFoiLCIyNjEzNjY5ODIxMjc5MTUwMDgiXQ",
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
etag: W/"5ff-BaOxQcG5ETMQ6SZfo49eklAeWt8"

{
  "items": [
    {
      "id": "261366966789345280",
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
      "trackingStatusSince": "2026-12-23T05:39:30.515Z",
      "dispatchedAt": "2026-12-23T05:39:22.031Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    },
    {
      "id": "261366957842894848",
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
      "trackingStatusSince": "2026-12-23T05:39:29.212Z",
      "dispatchedAt": "2026-12-23T05:39:21.880Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIzVDA1OjM5OjIyLjAzMTAwMFoiLCIyNjEzNjY5NjY3ODkzNDUyODAiXQ",
    "endCursor": "WyIyMDI2LTEyLTIzVDA1OjM5OjIxLjg4MDAwMFoiLCIyNjEzNjY5NTc4NDI4OTQ4NDgiXQ",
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

