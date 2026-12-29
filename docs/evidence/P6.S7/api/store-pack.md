# GET /store/pack/:variantId

The pack as it is now, read past the page cache by an old cart line or a refused form.

### The store's own pack

```http
GET http://127.0.0.1:23100/store/pack/9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"221-jQOakbDJXjYFL0Vb6syysCfZICQ"
date: Tue, 29 Dec 2026 02:11:02 GMT

{
  "positions": [
    {
      "position": 0,
      "productName": "فستان صيفي تجريبي",
      "quantity": 1,
      "choices": [
        {
          "variantId": "10",
          "label": "أسود",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "11",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    },
    {
      "position": 1,
      "productName": "وسادة مطرزة تجريبية",
      "quantity": 2,
      "choices": [
        {
          "variantId": "16",
          "label": "أحمر",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "17",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    }
  ]
}
```

### The same pack asked by a store of another business: 404

```http
GET http://127.0.0.1:23100/store/pack/9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_SECOND>

HTTP/1.1 404 Not Found
date: Tue, 29 Dec 2026 02:11:02 GMT
```

### And by another store of the same business: 404

```http
GET http://127.0.0.1:23100/store/pack/9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_EN>

HTTP/1.1 404 Not Found
date: Tue, 29 Dec 2026 02:11:03 GMT
```

