# POST /api/store/abandoned-checkouts (the storefront relay)

The checkout form sends what the buyer typed once its name, phone, wilaya and commune are valid, debounced (D3470); the storefront names the store of the `Host`, signs the call with the buyer's address and relays the api's `POST /store/abandoned-checkouts` (D3465). The answer is always 200 `{ status: 'abandoned' }`, with no row id, whether the row was created, updated or already converted (D3466); 400 `{ code }` for a body off the contract; 429 with `Retry-After` past `storefront-abandoned` (30 a minute per address, D3467). Items only: no client total is stored (D3422).

### A form with a valid name, phone, wilaya and commune: 200, abandoned

```http
POST http://127.0.0.1:23001/api/store/abandoned-checkouts
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.41

{
  "deviceId": "00000000-0000-4000-8000-000000000021",
  "stopdesk": false,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:17 GMT

{
  "status": "abandoned"
}
```

### The same device and phone again with the name edited: the same 200 (an upsert, see the Admin page)

```http
POST http://127.0.0.1:23001/api/store/abandoned-checkouts
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.41

{
  "deviceId": "00000000-0000-4000-8000-000000000021",
  "stopdesk": false,
  "orderClient": {
    "name": "Test Buyer Edited",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:17 GMT

{
  "status": "abandoned"
}
```

### A body off the contract: 400 with a code only

```http
POST http://127.0.0.1:23001/api/store/abandoned-checkouts
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.41

{
  "deviceId": "not-a-uuid"
}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:17 GMT

{
  "code": "abandoned.invalid-body"
}
```

