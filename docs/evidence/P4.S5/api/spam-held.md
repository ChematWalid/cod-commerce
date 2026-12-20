# GET /spam/held, /spam/held/devices and /spam/summary

The held review (D4500, D4510): reads need `orders.spam.view` on the store, a hold of another store or business reads as unknown. A row carries the buyer (the phone is masked as `0555 •• •• 55` unless the caller holds `orders.spam.view-phone`; the demo owner holds every key, so it sees the full number), the reasons with their params, the device block (key, os, browser, in-app, device type and the device's 24 h counts; no raw IP and no full user agent, D4516) and `expiresAt`, 30 days after `createdAt`. `nextAfter` is the keyset cursor.

### The Arabic store's held submits, newest first (7: TEST_ORDER and JUNK_PHONE with distinctDigits 1 each; expiresAt = createdAt + 30 days)

```http
GET http://127.0.0.1:23100/spam/held
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ea1-LSL64zf474yXOG79Ttuy2KfjYdI"

{
  "items": [
    {
      "id": "<HOLD_KEPT>",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:04.992Z",
      "expiresAt": "2027-01-03T17:33:04.992Z",
      "customer": {
        "name": "test",
        "phone": "+213555555555",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000065",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    },
    {
      "id": "254661297793142784",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:04.739Z",
      "expiresAt": "2027-01-03T17:33:04.739Z",
      "customer": {
        "name": "test",
        "phone": "+213666666666",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000064",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 2,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 2
      }
    },
    {
      "id": "254661296757149696",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:04.487Z",
      "expiresAt": "2027-01-03T17:33:04.487Z",
      "customer": {
        "name": "test",
        "phone": "+213777777777",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000064",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    },
    {
      "id": "<HOLD_DISCARD>",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:04.241Z",
      "expiresAt": "2027-01-03T17:33:04.241Z",
      "customer": {
        "name": "test",
        "phone": "+213555555555",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000063",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    },
    {
      "id": "<HOLD_RELEASE>",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:03.965Z",
      "expiresAt": "2027-01-03T17:33:03.965Z",
      "customer": {
        "name": "test",
        "phone": "+213777777777",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000062",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    },
    {
      "id": "254661293527535616",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:03.711Z",
      "expiresAt": "2027-01-03T17:33:03.711Z",
      "customer": {
        "name": "test",
        "phone": "+213666666666",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000061",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 2,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 2
      }
    },
    {
      "id": "254661292239884288",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:03.406Z",
      "expiresAt": "2027-01-03T17:33:03.406Z",
      "customer": {
        "name": "test",
        "phone": "+213555555555",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000061",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    }
  ],
  "nextAfter": null
}
```

### The same list narrowed to one device (the filter of the By device view)

```http
GET http://127.0.0.1:23100/spam/held?deviceKey=00000000-0000-4000-8000-000000000061
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"442-h2Y0feI+gNLfHwMVlDreSLqIL54"

{
  "items": [
    {
      "id": "254661293527535616",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:03.711Z",
      "expiresAt": "2027-01-03T17:33:03.711Z",
      "customer": {
        "name": "test",
        "phone": "+213666666666",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000061",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 2,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 2
      }
    },
    {
      "id": "254661292239884288",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-04T17:33:03.406Z",
      "expiresAt": "2027-01-03T17:33:03.406Z",
      "customer": {
        "name": "test",
        "phone": "+213555555555",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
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
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000061",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 1
      }
    }
  ],
  "nextAfter": null
}
```

### By device: five devices, each with its held count and its newest hold

```http
GET http://127.0.0.1:23100/spam/held/devices
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"bf7-BoUNHc4vAn4H0Sjyajj1Ir8xhmU"

{
  "items": [
    {
      "deviceKey": "00000000-0000-4000-8000-000000000065",
      "heldCount": 1,
      "latest": {
        "id": "<HOLD_KEPT>",
        "storeId": "<STORE_DEMO>",
        "createdAt": "2026-12-04T17:33:04.992Z",
        "expiresAt": "2027-01-03T17:33:04.992Z",
        "customer": {
          "name": "test",
          "phone": "+213555555555",
          "provinceCode": "16",
          "townOns": "1601"
        },
        "items": [
          {
            "variantId": "69",
            "quantity": 1
          }
        ],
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
          "os": "Android",
          "key": "00000000-0000-4000-8000-000000000065",
          "inApp": "browser",
          "browser": "Chrome",
          "phones24h": 1,
          "deviceType": "mobile",
          "wilayas24h": 1,
          "submissions24h": 1
        }
      }
    },
    {
      "deviceKey": "00000000-0000-4000-8000-000000000064",
      "heldCount": 2,
      "latest": {
        "id": "254661297793142784",
        "storeId": "<STORE_DEMO>",
        "createdAt": "2026-12-04T17:33:04.739Z",
        "expiresAt": "2027-01-03T17:33:04.739Z",
        "customer": {
          "name": "test",
          "phone": "+213666666666",
          "provinceCode": "16",
          "townOns": "1601"
        },
        "items": [
          {
            "variantId": "69",
            "quantity": 1
          }
        ],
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
          "os": "Android",
          "key": "00000000-0000-4000-8000-000000000064",
          "inApp": "browser",
          "browser": "Chrome",
          "phones24h": 2,
          "deviceType": "mobile",
          "wilayas24h": 1,
          "submissions24h": 2
        }
      }
    },
    {
      "deviceKey": "00000000-0000-4000-8000-000000000063",
      "heldCount": 1,
      "latest": {
        "id": "<HOLD_DISCARD>",
        "storeId": "<STORE_DEMO>",
        "createdAt": "2026-12-04T17:33:04.241Z",
        "expiresAt": "2027-01-03T17:33:04.241Z",
        "customer": {
          "name": "test",
          "phone": "+213555555555",
          "provinceCode": "16",
          "townOns": "1601"
        },
        "items": [
          {
            "variantId": "69",
            "quantity": 1
          }
        ],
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
          "os": "Android",
          "key": "00000000-0000-4000-8000-000000000063",
          "inApp": "browser",
          "browser": "Chrome",
          "phones24h": 1,
          "deviceType": "mobile",
          "wilayas24h": 1,
          "submissions24h": 1
        }
      }
    },
    {
      "deviceKey": "00000000-0000-4000-8000-000000000062",
      "heldCount": 1,
      "latest": {
        "id": "<HOLD_RELEASE>",
        "storeId": "<STORE_DEMO>",
        "createdAt": "2026-12-04T17:33:03.965Z",
        "expiresAt": "2027-01-03T17:33:03.965Z",
        "customer": {
          "name": "test",
          "phone": "+213777777777",
          "provinceCode": "16",
          "townOns": "1601"
        },
        "items": [
          {
            "variantId": "69",
            "quantity": 1
          }
        ],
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
          "os": "Android",
          "key": "00000000-0000-4000-8000-000000000062",
          "inApp": "browser",
          "browser": "Chrome",
          "phones24h": 1,
          "deviceType": "mobile",
          "wilayas24h": 1,
          "submissions24h": 1
        }
      }
    },
    {
      "deviceKey": "00000000-0000-4000-8000-000000000061",
      "heldCount": 2,
      "latest": {
        "id": "254661293527535616",
        "storeId": "<STORE_DEMO>",
        "createdAt": "2026-12-04T17:33:03.711Z",
        "expiresAt": "2027-01-03T17:33:03.711Z",
        "customer": {
          "name": "test",
          "phone": "+213666666666",
          "provinceCode": "16",
          "townOns": "1601"
        },
        "items": [
          {
            "variantId": "69",
            "quantity": 1
          }
        ],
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
          "os": "Android",
          "key": "00000000-0000-4000-8000-000000000061",
          "inApp": "browser",
          "browser": "Chrome",
          "phones24h": 2,
          "deviceType": "mobile",
          "wilayas24h": 1,
          "submissions24h": 2
        }
      }
    }
  ],
  "nextAfter": null
}
```

### Held submits per store of the caller

```http
GET http://127.0.0.1:23100/spam/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-5dX9hMIt3uuqTop5h1GPglnzlv4"

{
  "stores": [
    {
      "storeId": "<STORE_DEMO>",
      "heldCount": 7
    }
  ]
}
```

### The other business's owner: none of the first business's holds

```http
GET http://127.0.0.1:23100/spam/held
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1d-zowyl8JHfSDhxnHPt40TODWB/g0"

{
  "items": [],
  "nextAfter": null
}
```

### The other business's owner discarding a hold of the first business: 404, the hold stays

```http
POST http://127.0.0.1:23100/spam/held/<HOLD_KEPT>/discard
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-hlD9XgObxd8OrTlJMMQ6rWC4CfI"

{
  "code": "spam.hold-not-found"
}
```

