# POST /orders/dispatch/orders

What the dispatch dialog shows of the orders asked about: number, buyer name, lines and chosen account; no phone and no address. An order out of reach or unknown has no entry. It writes nothing.

### Two orders and an unknown id: two entries

```http
POST http://127.0.0.1:23100/orders/dispatch/orders
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>",
    "261022122921431040",
    "9007199254740881"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1ae-ySQadOX4xld21fESIK6NVOzdvCg"

[
  {
    "id": "<ID_3760>",
    "orderNumber": "#00000103",
    "customerName": "Amina Benali",
    "items": [
      {
        "label": "قميص كتان للدفع عند الاستلام - صغير",
        "quantity": 1
      }
    ],
    "carrierAccountId": "<ACCOUNT_CENTRE>"
  },
  {
    "id": "261022122921431040",
    "orderNumber": "#00000104",
    "customerName": "Lila Cherif",
    "items": [
      {
        "label": "قميص كتان للدفع عند الاستلام - صغير",
        "quantity": 1
      }
    ],
    "carrierAccountId": null
  }
]
```

### The other business's owner asks for the same ids: nothing

```http
POST http://127.0.0.1:23100/orders/dispatch/orders
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>",
    "261022122921431040",
    "9007199254740881"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"

[]
```

