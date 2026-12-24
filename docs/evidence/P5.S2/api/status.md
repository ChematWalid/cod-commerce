# PATCH /orders/tracking/:id

Sets the stage of a parcel whose carrier reports none (`tracking.update`).

### In the desk to in transit

```http
PATCH http://127.0.0.1:23100/orders/tracking/261706805057425408
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "trackingStatus": "in-transit"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3d2-Ums4HfkuU9nHvMxZTDKyx9dtGTI"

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
  "trackingStatusSince": "2026-12-24T04:09:32.395Z",
  "dispatchedAt": "2026-12-24T04:09:30.297Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "8 Rue des Frères Bouadou",
  "buyerNote": null,
  "history": [
    {
      "status": "in-transit",
      "rawStatus": null,
      "occurredAt": "2026-12-24T04:09:32.395Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": true,
  "canDeliver": true,
  "canCloseOrder": false,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

### A final stage is refused here: 422

```http
PATCH http://127.0.0.1:23100/orders/tracking/261706805057425408
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "trackingStatus": "delivered"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"61-QFc56Q1E0oTwUwePN2BRkA2C3oA"

{
  "statusCode": 422,
  "code": "tracking.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business's parcel: 404

```http
PATCH http://127.0.0.1:23100/orders/tracking/261706805057425408
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "trackingStatus": "in-transit"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"55-/O8Iekn5HUL6iaf6X36gfBDMcSs"

{
  "statusCode": 404,
  "code": "tracking.parcel-not-found",
  "message": "Shipment not found."
}
```

