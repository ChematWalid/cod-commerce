# POST /api/store/abandoned-checkouts and abandonedCheckouts, with a pack

An abandoned checkout keeps what the buyer chose, and staff read it.

### The form is left after the choice

```http
POST http://127.0.0.1:23001/api/store/abandoned-checkouts
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.71

{
  "deviceId": "00000000-0000-4000-8000-000000000199",
  "stopdesk": false,
  "orderClient": {
    "name": "Lila Buyer",
    "phone": "0555060199",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 09:04:07 GMT

{
  "status": "abandoned"
}
```

### Staff read the products of the pack

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "query ($storeId: String) { abandonedCheckouts(storeId: $storeId) { items { customerName items { variantId quantity contents { variantId quantity } } } } }",
  "variables": {
    "storeId": "<STORE_DEMO>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"c0-st/cTTW4+YR9OWkLMMCQjzXc0nI"
date: Tue, 29 Dec 2026 09:04:07 GMT

{
  "data": {
    "abandonedCheckouts": {
      "items": [
        {
          "customerName": "Lila Buyer",
          "items": [
            {
              "variantId": "9",
              "quantity": 1,
              "contents": [
                {
                  "variantId": "10",
                  "quantity": 1
                },
                {
                  "variantId": "17",
                  "quantity": 2
                }
              ]
            }
          ]
        }
      ]
    }
  }
}
```

