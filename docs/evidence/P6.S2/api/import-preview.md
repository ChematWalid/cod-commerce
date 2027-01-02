# POST /inventory/imports/:id/preview

What a sheet with a `location` column would change. Writes nothing.

### One change, one location not found

```http
POST http://127.0.0.1:23100/inventory/imports/264926182116429824/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"200-5+w+CmPbfSET0VCV9rQWN8/Sdpk"
date: Sat, 02 Jan 2027 01:22:04 GMT

{
  "importId": "264926182116429824",
  "etag": "\"0978b21b0fd9adf51c41c0120c302270\"",
  "unchangedCount": 0,
  "keptLowQuantityCount": 0,
  "changes": [
    {
      "location": "Oran depot",
      "row": 2,
      "variantId": "74",
      "sku": "",
      "name": "Synthetic linen bag - Blue",
      "locationId": "264925159498977280",
      "now": {
        "quantity": 0,
        "lowQuantity": null,
        "price": null
      },
      "next": {
        "quantity": 5,
        "lowQuantity": null,
        "price": null
      },
      "version": "kzv0xYNlCSbqEQIS"
    }
  ],
  "problems": [
    {
      "location": "Nowhere",
      "row": 3,
      "variantId": null,
      "sku": "",
      "name": "",
      "problem": "location-not-found"
    }
  ]
}
```

