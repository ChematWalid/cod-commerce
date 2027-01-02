# GET /inventory/:id/count

What a count has to say about the product: is the box of an unconfirmed parcel in the number? `awaitingPickup` units are packed in confirmed parcels and off the books. Needs `inventory.stock.adjust`; `onHand` also `inventory.stock.view`.

### One question, two units to leave out, and the number on the books

```http
GET http://127.0.0.1:23100/inventory/265009235677417472/count
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a6-eYheftwqBKxaGlCYwmgLauZckTI"
date: Sat, 02 Jan 2027 06:53:27 GMT

{
  "questions": [
    {
      "shipmentId": "20",
      "units": 1,
      "orderNumber": "#00000027",
      "packedAt": "2027-01-02T06:52:08.604Z",
      "company": "Elogistia Oran"
    }
  ],
  "awaitingPickup": 2,
  "onHand": 2
}
```

### A member who may not open the order, nor see stock: no number

```http
GET http://127.0.0.1:23100/inventory/265009235677417472/count
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"94-Nj9/RAK0ZjO+Um4t+NmWvHZ1vUU"
date: Sat, 02 Jan 2027 06:53:28 GMT

{
  "questions": [
    {
      "shipmentId": "20",
      "units": 1,
      "orderNumber": null,
      "packedAt": "2027-01-02T06:52:08.604Z",
      "company": "Elogistia Oran"
    }
  ],
  "awaitingPickup": 2
}
```

### Without inventory.stock.adjust: 403

```http
GET http://127.0.0.1:23100/inventory/265009235677417472/count
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8d-pK2MN1QYFCK8uoVNZCUUK4Y2pwo"
date: Sat, 02 Jan 2027 06:53:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T06:53:28.584Z",
  "path": "/inventory/265009235677417472/count"
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/inventory/265009235677417472/count
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Sat, 02 Jan 2027 06:53:28 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

