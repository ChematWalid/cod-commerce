# GET /customers/:id, with the cash of a found parcel

`foundParcels` says how much of `kpis.spent` came from orders made for found parcels, for everybody who may see what was spent. Its `orders` are only those the caller may open.

### The cash, and the order it came from

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_FOUND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e0-czXxyHGqpvdq64J9UFec2W7kwy8"
date: Sat, 02 Jan 2027 02:15:16 GMT

{
  "id": "<CUSTOMER_FOUND>",
  "name": "Mounir Belkacem",
  "phone": "+213555010021",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2027-01-02T02:14:30.900Z",
  "lastOrderAt": "2027-01-02T02:14:30.900Z",
  "kpis": {
    "orders": {
      "count": 1,
      "inProgress": 0
    },
    "delivered": {
      "count": 0,
      "of": 0,
      "percent": null
    },
    "returned": {
      "count": 0,
      "lastAt": null
    },
    "spent": 3000
  },
  "internalNote": "",
  "isBanned": false,
  "banReason": null,
  "bannedAt": null,
  "mayBlock": true,
  "mayEditNote": true,
  "inProgress": {
    "items": [],
    "total": 0
  },
  "orders": {
    "items": [
      {
        "id": "<ORDER_APART>",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000027",
        "status": "canceled",
        "createdAt": "2027-01-02T02:14:30.900Z",
        "itemCount": 1,
        "total": 3000
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 50
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 1
    }
  ],
  "foundParcels": {
    "amount": 3000,
    "count": 1,
    "orders": [
      {
        "id": "<ORDER_MADE>",
        "orderNumber": "#00000028"
      }
    ]
  },
  "block": {
    "ordersPlaced": 0,
    "cancellable": 0,
    "reasonRequired": false,
    "cancelReasons": []
  }
}
```

### A member who may see customers, but no order: the cash without the order

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_FOUND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"24d-G4z0evtY2hxZ8Jwpwx7LeMwVSOU"
date: Sat, 02 Jan 2027 02:15:17 GMT

{
  "id": "<CUSTOMER_FOUND>",
  "name": "Mounir Belkacem",
  "phone": "0555 •• •• 21",
  "phoneVisible": false,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2027-01-02T02:14:30.900Z",
  "lastOrderAt": "2027-01-02T02:14:30.900Z",
  "kpis": {
    "orders": {
      "count": 1,
      "inProgress": 0
    },
    "delivered": {
      "count": 0,
      "of": 0,
      "percent": null
    },
    "returned": {
      "count": 0,
      "lastAt": null
    },
    "spent": 3000
  },
  "internalNote": "",
  "mayBlock": false,
  "mayEditNote": false,
  "inProgress": {
    "items": [],
    "total": 0
  },
  "orders": {
    "items": [],
    "total": 0,
    "page": 1,
    "limit": 50
  },
  "addresses": [],
  "foundParcels": {
    "amount": 3000,
    "count": 1,
    "orders": []
  },
  "block": null
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_FOUND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-9wG1NbyZm2tko8E9eHt0zffo2Ik"
date: Sat, 02 Jan 2027 02:15:17 GMT

{
  "code": "customers.not-found"
}
```

