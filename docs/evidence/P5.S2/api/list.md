# GET /orders/tracking

A keyset page, newest dispatch first.

### Late parcels only

```http
GET http://127.0.0.1:23100/orders/tracking?view=all&storeIds=<STORE_DEMO>&late=1
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"64f-rsrOYFoC6hdIZObuMxPPveTOF/4"

{
  "items": [
    {
      "id": "261706805057425408",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000007",
      "status": "Shipped",
      "customerName": "Yacine Haddad",
      "phoneE164": "+213555010006",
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
      "trackingNumber": "#00000007",
      "trackingStatus": "in-transit",
      "rawTrackingStatus": null,
      "trackingStatusSince": "2026-12-20T04:09:34.446Z",
      "dispatchedAt": "2026-12-24T04:09:30.297Z",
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
      "id": "261706811332104192",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000010",
      "status": "Shipped",
      "customerName": "Rachid Ouali",
      "phoneE164": "+213555010009",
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
      "trackingNumber": "#00000010",
      "trackingStatus": "suspended",
      "rawTrackingStatus": "Client injoignable",
      "trackingStatusSince": "2026-12-20T04:09:34.719Z",
      "dispatchedAt": "2026-12-24T04:09:30.289Z",
      "late": true,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTI0VDA0OjA5OjMwLjI5NzAwMFoiLCIyNjE3MDY4MDUwNTc0MjU0MDgiXQ",
    "endCursor": "WyIyMDI2LTEyLTI0VDA0OjA5OjMwLjI4OTAwMFoiLCIyNjE3MDY4MTEzMzIxMDQxOTIiXQ",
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
etag: W/"601-dsp6gCiIm1QLm5jqqOdrWyh9F5E"

{
  "items": [
    {
      "id": "261706792172523520",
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
      "trackingStatusSince": "2026-12-24T04:09:32.611Z",
      "dispatchedAt": "2026-12-24T04:09:30.529Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    },
    {
      "id": "261706798682083328",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000004",
      "status": "Delivered",
      "customerName": "Nadia Cherif",
      "phoneE164": "+213555010003",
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
      "trackingNumber": "#00000004",
      "trackingStatus": "delivered",
      "rawTrackingStatus": null,
      "trackingStatusSince": "2026-12-24T04:09:32.955Z",
      "dispatchedAt": "2026-12-24T04:09:30.199Z",
      "late": false,
      "payoutState": null,
      "hasCourierNotes": false,
      "labelStatus": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTI0VDA0OjA5OjMwLjUyOTAwMFoiLCIyNjE3MDY3OTIxNzI1MjM1MjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTI0VDA0OjA5OjMwLjE5OTAwMFoiLCIyNjE3MDY3OTg2ODIwODMzMjgiXQ",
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

