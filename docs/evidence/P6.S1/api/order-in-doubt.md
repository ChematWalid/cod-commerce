# What waits while a parcel is in doubt

The units stay off the shelf, so nothing that needs them settled goes through.

### Cancelling the order: 409

```http
POST http://127.0.0.1:23100/orders/cancel/<ORDER_UNSURE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"f1-Zx5Uz7+RF1IEWk13cRNMDpLqfEs"
date: Fri, 01 Jan 2027 13:03:02 GMT

{
  "statusCode": 409,
  "code": "order-ops.parcel-in-doubt",
  "message": "The delivery company did not confirm whether it has this order's parcel. First answer on the order page: was the parcel sent or not?",
  "path": "/orders/cancel/<ORDER_UNSURE>"
}
```

### Starting to count its product: 409, the order is named

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 7543d6b6-fc63-4ae4-9ed6-3462973f582c

{
  "inventories": [
    {
      "variantId": "120",
      "quantity": 5
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"f0-6/JEhWsUvXwAX2swvboRl09FnZQ"
date: Fri, 01 Jan 2027 13:03:02 GMT

{
  "statusCode": 409,
  "code": "inventory.order-in-doubt",
  "message": "Order #00000022 has a parcel the delivery company did not confirm: it may have it. Open the order and answer whether the parcel was sent, then count.",
  "orderNumber": "#00000022"
}
```

### Deleting the delivery agent: 409, with how many parcels

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_ENDS_CARRIER>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"122-3arOZeTsLr1emIbvEbF+KoA+joY"
date: Fri, 01 Jan 2027 13:03:02 GMT

{
  "statusCode": 409,
  "code": "carriers.account-has-parcels-in-doubt",
  "message": "4 parcels sent with this account are not confirmed by the delivery company. First answer on their orders whether they were sent, then delete the account.",
  "path": "/delivery/carriers/<ACCOUNT_ENDS_CARRIER>",
  "parcels": 4
}
```

### One unit of five is off the shelf

```console
$ select the order and its product's stock
order: Confirmed
stock: 4 on the shelf, 0 reserved
```

