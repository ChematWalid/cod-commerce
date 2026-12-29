# GET /spam/held with a pack

A held order shows what is in its pack.

### The held order, with the products of its pack

```http
GET http://127.0.0.1:23100/spam/held
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"37f-pOo+9IIkse/CXtptENLVXHmfpy4"
date: Tue, 29 Dec 2026 02:11:15 GMT

{
  "items": [
    {
      "id": "<HOLD>",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-29T02:11:15.653Z",
      "expiresAt": "2027-01-28T02:11:15.653Z",
      "customer": {
        "name": "test",
        "phone": "+213555555555",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "9",
          "label": "حزمة الصيف التجريبية",
          "quantity": 1,
          "contents": [
            {
              "variantId": "10",
              "label": "فستان صيفي تجريبي - أسود",
              "quantity": 1
            },
            {
              "variantId": "16",
              "label": "وسادة مطرزة تجريبية - أحمر",
              "quantity": 1
            },
            {
              "variantId": "17",
              "label": "وسادة مطرزة تجريبية - بيج",
              "quantity": 1
            }
          ]
        }
      ],
      "total": 7400,
      "reasons": [
        {
          "code": "TEST_ORDER"
        },
        {
          "code": "JUNK_PHONE",
          "params": {
            "distinctDigits": 1
          }
        }
      ],
      "device": {
        "os": "other",
        "key": "00000000-0000-4000-8000-000000000202",
        "inApp": "browser",
        "browser": "other",
        "phones24h": 1,
        "deviceType": "desktop",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    }
  ],
  "nextAfter": null
}
```

