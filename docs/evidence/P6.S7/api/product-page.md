# GET /store/product/:slug of a pack

The public product page of a pack: what it holds and what can be chosen. Its products are counted (20 of each), yet no answer tells a stock count, or the price or share of a product in it.

### The demo pack: one dress and two cushions, each in a colour to choose

```http
GET http://127.0.0.1:23100/store/product/%D8%AD%D8%B2%D9%85%D8%A9-%D8%A7%D9%84%D8%B5%D9%8A%D9%81-%D8%A7%D9%84%D8%AA%D8%AC%D8%B1%D9%8A%D8%A8%D9%8A%D8%A9
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e2-pyp+bgkK6mwoECTzNnoWofL4HBY"
date: Tue, 29 Dec 2026 09:04:04 GMT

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
    }
  ],
  "metaTitle": "",
  "metaDescription": ""
}
```

