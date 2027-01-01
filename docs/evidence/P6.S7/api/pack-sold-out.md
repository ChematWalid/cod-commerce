# GET /store/product/:slug, GET /store/products, POST /api/store/cart-quote and PATCH /catalog/products/:id of a sold-out pack

Every colour of the dress is out and the dress takes no orders when out, so the pack can't be filled. The pack follows its products: the page, the list and the quote say sold out, and it has no stock setting of its own.

### The product page: sold out, not orderable, its choices still there

```http
GET http://127.0.0.1:23100/store/product/%D8%AD%D8%B2%D9%85%D8%A9-%D8%A7%D9%84%D8%B5%D9%8A%D9%81-%D8%A7%D9%84%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A%D8%A9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e2-Guezjl/nhvu2aUPCaybGTdT2RRg"
date: Tue, 29 Dec 2026 09:05:02 GMT

{
  "id": "6",
  "slug": "حزمة-الصيف-التجريبية",
  "name": "حزمة الصيف التجريبية",
  "description": "",
  "images": [
    {
      "path": "preview/a3/a3671f1ab725ec7ae06341c9eb017bb6__preview.png",
      "alt": "حزمة الصيف التجريبية"
    }
  ],
  "optionGroups": [],
  "variants": [
    {
      "id": "9",
      "sku": "DEMO-PACK",
      "price": 6900,
      "oldPrice": null,
      "optionCodes": [],
      "imagePath": null,
      "soldOut": true,
      "orderable": false,
      "pack": {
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
                "soldOut": true,
                "orderable": false
              },
              {
                "variantId": "11",
                "label": "بيج",
                "imagePath": null,
                "soldOut": true,
                "orderable": false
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
    }
  ],
  "metaTitle": "",
  "metaDescription": ""
}
```

### The list: the pack's card is sold out

```http
GET http://127.0.0.1:23100/store/products?take=48
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b8-1JcvkLNNAuBj9oF8S8Jo9nlXem4"
date: Tue, 29 Dec 2026 09:05:03 GMT

{
  "items": [
    {
      "id": "11",
      "slug": "عطر-العود-التجريبي",
      "name": "عطر العود التجريبي",
      "price": 3800,
      "oldPrice": null,
      "imagePath": "preview/f9/f986b334f92a7875a5b517f11db763b9__preview.png",
      "soldOut": false
    },
    {
      "id": "10",
      "slug": "وسادة-مطرزة-تجريبية",
      "name": "وسادة مطرزة تجريبية",
      "price": 1600,
      "oldPrice": null,
      "imagePath": "preview/0a/0a9250d10dcf69770b87deeb61ce058b__preview.png",
      "soldOut": false
    },
    {
      "id": "9",
      "slug": "مصباح-مكتب-تجريبي",
      "name": "مصباح مكتب تجريبي",
      "price": 2700,
      "oldPrice": null,
      "imagePath": "preview/11/111c3ebccc48da7c03c24b298bf049ba__preview.png",
      "soldOut": false
    },
    {
      "id": "8",
      "slug": "صندل-جلدي-تجريبي",
      "name": "صندل جلدي تجريبي",
      "price": 3200,
      "oldPrice": null,
      "imagePath": "preview/eb/eb2092c5c8c58570c0a59f0e02f54dd7__preview.png",
      "soldOut": false
    },
    {
      "id": "7",
      "slug": "فستان-صيفي-تجريبي",
      "name": "فستان صيفي تجريبي",
      "price": 4900,
      "oldPrice": 5900,
      "imagePath": "preview/d5/d5c27252160da096d108a493b6d0066b__preview.png",
      "soldOut": true
    },
    {
      "id": "6",
      "slug": "حزمة-الصيف-التجريبية",
      "name": "حزمة الصيف التجريبية",
      "price": 6900,
      "oldPrice": null,
      "imagePath": "preview/a3/a3671f1ab725ec7ae06341c9eb017bb6__preview.png",
      "soldOut": true
    },
    {
      "id": "5",
      "slug": "حقيبة-قماشية-تجريبية",
      "name": "حقيبة قماشية تجريبية",
      "price": 1800,
      "oldPrice": 2200,
      "imagePath": "preview/79/79df2a38386cb412904ca8ad44c78595__preview.png",
      "soldOut": false
    },
    {
      "id": "4",
      "slug": "قارورة-ماء-تجريبية",
      "name": "قارورة ماء تجريبية",
      "price": 1500,
      "oldPrice": null,
      "imagePath": "preview/b4/b4111f98747e0bb4137f817940f43226__preview.png",
      "soldOut": false
    },
    {
      "id": "1",
      "slug": "قميص-قطني-تجريبي",
      "name": "قميص قطني تجريبي",
      "price": 2500,
      "oldPrice": null,
      "imagePath": "preview/f4/f4559b69091af983f02221e8f2686e91__preview.png",
      "soldOut": false
    }
  ],
  "totalItems": 9,
  "skip": 0,
  "take": 48
}
```

### The quote names the pack, not the dress: sold-out, no token

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.70

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "16",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 1
        }
      ]
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 09:05:03 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "9",
      "productId": "6",
      "variantId": "9",
      "quantity": 1,
      "originalPrice": 6900,
      "unitPrice": 6900,
      "totalPrice": 6900,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 6900,
  "discountTotal": 0,
  "delivery": {
    "resolved": true,
    "fee": 500,
    "overweightFee": 0,
    "waived": false,
    "price": 500,
    "freeShipping": false,
    "speed": "standard"
  },
  "total": 7400,
  "savings": 0,
  "nudge": null,
  "applied": [],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": false,
  "orderPricingMode": "quote",
  "lineProblems": [
    {
      "variantId": "9",
      "reason": "sold-out"
    }
  ],
  "quoteToken": null,
  "expiresAt": null
}
```

### The stock setting written for a pack (en): refused

```http
PATCH http://127.0.0.1:23100/catalog/products/6?languageCode=en
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "settings": {
    "allowOutOfStockOrders": false
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"7d-+8h5MRhKZuzonPi99mmmBZL1o+w"
date: Tue, 29 Dec 2026 09:05:03 GMT

{
  "statusCode": 400,
  "code": "catalog.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/catalog/products/6"
}
```

### The stock setting written for a pack (ar): refused

```http
PATCH http://127.0.0.1:23100/catalog/products/6?languageCode=ar
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "settings": {
    "allowOutOfStockOrders": false
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"85-hgt918LQ6Bde7KW7QGljqBEavLE"
date: Tue, 29 Dec 2026 09:05:03 GMT

{
  "statusCode": 400,
  "code": "catalog.invalid-input",
  "message": "بعض البيانات غير صالحة.",
  "path": "/catalog/products/6"
}
```

### The dresses are back: on sale, with nothing written for the pack

```http
GET http://127.0.0.1:23100/store/product/%D8%AD%D8%B2%D9%85%D8%A9-%D8%A7%D9%84%D8%B5%D9%8A%D9%81-%D8%A7%D9%84%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A%D8%A9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e2-15h5A0y51IJWE+9pI3AU0dOhlsM"
date: Tue, 29 Dec 2026 09:05:29 GMT

{
  "id": "6",
  "slug": "حزمة-الصيف-التجريبية",
  "name": "حزمة الصيف التجريبية",
  "description": "",
  "images": [
    {
      "path": "preview/a3/a3671f1ab725ec7ae06341c9eb017bb6__preview.png",
      "alt": "حزمة الصيف التجريبية"
    }
  ],
  "optionGroups": [],
  "variants": [
    {
      "id": "9",
      "sku": "DEMO-PACK",
      "price": 6900,
      "oldPrice": null,
      "optionCodes": [],
      "imagePath": null,
      "soldOut": false,
      "orderable": true,
      "pack": {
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
                "soldOut": true,
                "orderable": false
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
    }
  ],
  "metaTitle": "",
  "metaDescription": ""
}
```

