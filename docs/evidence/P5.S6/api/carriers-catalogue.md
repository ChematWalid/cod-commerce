# GET /delivery/carriers/catalogue

Every system with its status for the caller's business. An experimental one is `coming_soon` until the flag is on.

### Flag off: ZR Express, Maystro and NOEST are coming soon

```http
GET http://127.0.0.1:23100/delivery/carriers/catalogue
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b8c-U5xREnSzeHeQ2+9razUqe8xI4tc"

{
  "families": [
    {
      "key": "private-courier",
      "names": {
        "ar": "موصّل خاص",
        "en": "Private Courier"
      },
      "systems": [
        {
          "key": "private-courier",
          "names": {
            "ar": "موصّل خاص",
            "en": "Private Courier"
          },
          "status": "available",
          "form": [
            {
              "key": "member",
              "label": {
                "ar": "الموظف المكلف بالتوصيل",
                "en": "Assigned employee"
              },
              "group": "config",
              "kind": "member",
              "required": true,
              "maxLength": 19
            }
          ],
          "capabilities": {
            "usesNetwork": false,
            "idempotentReference": true,
            "validation": false,
            "ownLabel": false,
            "manualStatus": true,
            "undispatch": true,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "volumetric": false
          }
        }
      ]
    },
    {
      "key": "yalidine",
      "names": {
        "ar": "منصة Yalidine",
        "en": "Yalidine platform"
      },
      "systems": [
        {
          "key": "yalidine",
          "names": {
            "ar": "Yalidine Express",
            "en": "Yalidine Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "goupex",
          "names": {
            "ar": "Goupex",
            "en": "Goupex"
          },
          "status": "coming_soon"
        },
        {
          "key": "economiqua",
          "names": {
            "ar": "Economiqua",
            "en": "Economiqua"
          },
          "status": "coming_soon"
        },
        {
          "key": "wecan",
          "names": {
            "ar": "WeCan Services",
            "en": "WeCan Services"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "ecotrack",
      "names": {
        "ar": "منصة Ecotrack",
        "en": "Ecotrack platform"
      },
      "systems": [
        {
          "key": "ecotrack",
          "names": {
            "ar": "Ecotrack",
            "en": "Ecotrack"
          },
          "status": "coming_soon"
        },
        {
          "key": "dhd",
          "names": {
            "ar": "DHD Express",
            "en": "DHD Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "anderson",
          "names": {
            "ar": "Anderson",
            "en": "Anderson"
          },
          "status": "coming_soon"
        },
        {
          "key": "tsl",
          "names": {
            "ar": "TSL Express",
            "en": "TSL Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "navex",
          "names": {
            "ar": "Navex Delivery",
            "en": "Navex Delivery"
          },
          "status": "coming_soon"
        },
        {
          "key": "48hr",
          "names": {
            "ar": "48HR Express",
            "en": "48HR Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "48hr-2",
          "names": {
            "ar": "48HR 2 Express",
            "en": "48HR 2 Express"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "zr-express",
      "names": {
        "ar": "ZR Express",
        "en": "ZR Express"
      },
      "systems": [
        {
          "key": "zr-express",
          "names": {
            "ar": "ZR Express",
            "en": "ZR Express"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "noest",
      "names": {
        "ar": "NOEST",
        "en": "NOEST"
      },
      "systems": [
        {
          "key": "noest",
          "names": {
            "ar": "NOEST",
            "en": "NOEST"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "maystro",
      "names": {
        "ar": "Maystro Delivery",
        "en": "Maystro Delivery"
      },
      "systems": [
        {
          "key": "maystro",
          "names": {
            "ar": "Maystro Delivery",
            "en": "Maystro Delivery"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "elogistia",
      "names": {
        "ar": "Elogistia",
        "en": "Elogistia"
      },
      "systems": [
        {
          "key": "elogistia",
          "names": {
            "ar": "Elogistia",
            "en": "Elogistia"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "ecom-delivery",
      "names": {
        "ar": "Ecom Delivery",
        "en": "Ecom Delivery"
      },
      "systems": [
        {
          "key": "ecom-delivery",
          "names": {
            "ar": "Ecom Delivery",
            "en": "Ecom Delivery"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "zimou",
      "names": {
        "ar": "Zimou Express",
        "en": "Zimou Express"
      },
      "systems": [
        {
          "key": "zimou",
          "names": {
            "ar": "Zimou Express",
            "en": "Zimou Express"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "osen",
      "names": {
        "ar": "Osen Express",
        "en": "Osen Express"
      },
      "systems": [
        {
          "key": "osen",
          "names": {
            "ar": "Osen Express",
            "en": "Osen Express"
          },
          "status": "coming_soon"
        }
      ]
    }
  ]
}
```

### Flag on for this business: available, with their connect forms

```http
GET http://127.0.0.1:23100/delivery/carriers/catalogue
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c4b-KxaTGaZx3F9vczG88KTzeZ97UQ8"

{
  "families": [
    {
      "key": "private-courier",
      "names": {
        "ar": "موصّل خاص",
        "en": "Private Courier"
      },
      "systems": [
        {
          "key": "private-courier",
          "names": {
            "ar": "موصّل خاص",
            "en": "Private Courier"
          },
          "status": "available",
          "form": [
            {
              "key": "member",
              "label": {
                "ar": "الموظف المكلف بالتوصيل",
                "en": "Assigned employee"
              },
              "group": "config",
              "kind": "member",
              "required": true,
              "maxLength": 19
            }
          ],
          "capabilities": {
            "usesNetwork": false,
            "idempotentReference": true,
            "validation": false,
            "ownLabel": false,
            "manualStatus": true,
            "undispatch": true,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "volumetric": false
          }
        }
      ]
    },
    {
      "key": "yalidine",
      "names": {
        "ar": "منصة Yalidine",
        "en": "Yalidine platform"
      },
      "systems": [
        {
          "key": "yalidine",
          "names": {
            "ar": "Yalidine Express",
            "en": "Yalidine Express"
          },
          "status": "available",
          "form": [
            {
              "key": "apiId",
              "label": {
                "ar": "معرّف API",
                "en": "API ID"
              },
              "group": "credential",
              "kind": "text",
              "required": true,
              "maxLength": 100
            },
            {
              "key": "apiToken",
              "label": {
                "ar": "رمز API",
                "en": "API token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            },
            {
              "key": "webhookSecret",
              "label": {
                "ar": "رمز Webhook السري",
                "en": "Webhook secret"
              },
              "group": "credential",
              "kind": "secret",
              "required": false,
              "maxLength": 200,
              "signsWebhooksOnly": true
            },
            {
              "key": "departureWilaya",
              "label": {
                "ar": "ولاية الانطلاق",
                "en": "Departure wilaya"
              },
              "group": "config",
              "kind": "wilaya",
              "required": true,
              "maxLength": 2
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": true,
            "manualStatus": false,
            "undispatch": true,
            "webhook": true,
            "polling": false,
            "prices": true,
            "supportsExchange": true,
            "lateCreateSeconds": 900
          }
        },
        {
          "key": "goupex",
          "names": {
            "ar": "Goupex",
            "en": "Goupex"
          },
          "status": "coming_soon"
        },
        {
          "key": "economiqua",
          "names": {
            "ar": "Economiqua",
            "en": "Economiqua"
          },
          "status": "coming_soon"
        },
        {
          "key": "wecan",
          "names": {
            "ar": "WeCan Services",
            "en": "WeCan Services"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "ecotrack",
      "names": {
        "ar": "منصة Ecotrack",
        "en": "Ecotrack platform"
      },
      "systems": [
        {
          "key": "ecotrack",
          "names": {
            "ar": "Ecotrack",
            "en": "Ecotrack"
          },
          "status": "coming_soon"
        },
        {
          "key": "dhd",
          "names": {
            "ar": "DHD Express",
            "en": "DHD Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "anderson",
          "names": {
            "ar": "Anderson",
            "en": "Anderson"
          },
          "status": "coming_soon"
        },
        {
          "key": "tsl",
          "names": {
            "ar": "TSL Express",
            "en": "TSL Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "navex",
          "names": {
            "ar": "Navex Delivery",
            "en": "Navex Delivery"
          },
          "status": "coming_soon"
        },
        {
          "key": "48hr",
          "names": {
            "ar": "48HR Express",
            "en": "48HR Express"
          },
          "status": "coming_soon"
        },
        {
          "key": "48hr-2",
          "names": {
            "ar": "48HR 2 Express",
            "en": "48HR 2 Express"
          },
          "status": "coming_soon"
        }
      ]
    },
    {
      "key": "zr-express",
      "names": {
        "ar": "ZR Express",
        "en": "ZR Express"
      },
      "systems": [
        {
          "key": "zr-express",
          "names": {
            "ar": "ZR Express",
            "en": "ZR Express"
          },
          "status": "available",
          "form": [
            {
              "key": "tenantId",
              "label": {
                "ar": "معرّف API",
                "en": "API ID"
              },
              "group": "credential",
              "kind": "text",
              "required": true,
              "maxLength": 100
            },
            {
              "key": "apiKey",
              "label": {
                "ar": "مفتاح API",
                "en": "API key"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 500
            },
            {
              "key": "webhookSecret",
              "label": {
                "ar": "رمز Webhook السري",
                "en": "Webhook secret"
              },
              "group": "credential",
              "kind": "secret",
              "required": false,
              "maxLength": 200,
              "signsWebhooksOnly": true
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": true,
            "ownLabel": false,
            "manualStatus": false,
            "undispatch": true,
            "webhook": true,
            "polling": true,
            "prices": true,
            "supportsExchange": true,
            "volumetric": true,
            "volumetricCm3PerKg": 5000,
            "lateCreateSeconds": 900
          }
        }
      ]
    },
    {
      "key": "noest",
      "names": {
        "ar": "NOEST",
        "en": "NOEST"
      },
      "systems": [
        {
          "key": "noest",
          "names": {
            "ar": "NOEST",
            "en": "NOEST"
          },
          "status": "available",
          "form": [
            {
              "key": "userGuid",
              "label": {
                "ar": "GUID",
                "en": "GUID"
              },
              "group": "credential",
              "kind": "text",
              "required": true,
              "maxLength": 100
            },
            {
              "key": "apiToken",
              "label": {
                "ar": "الرمز",
                "en": "Token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": false,
            "manualStatus": false,
            "undispatch": false,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "connectOnly": true
          }
        }
      ]
    },
    {
      "key": "maystro",
      "names": {
        "ar": "Maystro Delivery",
        "en": "Maystro Delivery"
      },
      "systems": [
        {
          "key": "maystro",
          "names": {
            "ar": "Maystro Delivery",
            "en": "Maystro Delivery"
          },
          "status": "available",
          "form": [
            {
              "key": "apiToken",
              "label": {
                "ar": "الرمز",
                "en": "Token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            },
            {
              "key": "storeId",
              "label": {
                "ar": "معرّف المتجر",
                "en": "Store ID"
              },
              "group": "config",
              "kind": "text",
              "required": false,
              "maxLength": 36,
              "pattern": "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": true,
            "manualStatus": false,
            "undispatch": true,
            "webhook": false,
            "polling": true,
            "prices": false,
            "supportsExchange": false,
            "lateCreateSeconds": 900,
            "pollBatchSize": 10
          }
        }
      ]
    },
    {
      "key": "elogistia",
      "names": {
        "ar": "Elogistia",
        "en": "Elogistia"
      },
      "systems": [
        {
          "key": "elogistia",
          "names": {
            "ar": "Elogistia",
            "en": "Elogistia"
          },
          "status": "available",
          "form": [
            {
              "key": "apiKey",
              "label": {
                "ar": "مفتاح API",
                "en": "API key"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": true,
            "manualStatus": false,
            "undispatch": true,
            "webhook": false,
            "polling": true,
            "prices": true,
            "supportsExchange": false,
            "lateCreateSeconds": 900,
            "pollBatchSize": 10
          }
        }
      ]
    },
    {
      "key": "ecom-delivery",
      "names": {
        "ar": "Ecom Delivery",
        "en": "Ecom Delivery"
      },
      "systems": [
        {
          "key": "ecom-delivery",
          "names": {
            "ar": "Ecom Delivery",
            "en": "Ecom Delivery"
          },
          "status": "available",
          "form": [
            {
              "key": "apiKey",
              "label": {
                "ar": "مفتاح API",
                "en": "API key"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            },
            {
              "key": "apiToken",
              "label": {
                "ar": "رمز API",
                "en": "API token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": false,
            "manualStatus": false,
            "undispatch": false,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "connectOnly": true
          }
        }
      ]
    },
    {
      "key": "zimou",
      "names": {
        "ar": "Zimou Express",
        "en": "Zimou Express"
      },
      "systems": [
        {
          "key": "zimou",
          "names": {
            "ar": "Zimou Express",
            "en": "Zimou Express"
          },
          "status": "available",
          "form": [
            {
              "key": "apiToken",
              "label": {
                "ar": "رمز API",
                "en": "API token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": false,
            "manualStatus": false,
            "undispatch": false,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "connectOnly": true
          }
        }
      ]
    },
    {
      "key": "osen",
      "names": {
        "ar": "Osen Express",
        "en": "Osen Express"
      },
      "systems": [
        {
          "key": "osen",
          "names": {
            "ar": "Osen Express",
            "en": "Osen Express"
          },
          "status": "available",
          "form": [
            {
              "key": "apiToken",
              "label": {
                "ar": "رمز API",
                "en": "API token"
              },
              "group": "credential",
              "kind": "secret",
              "required": true,
              "maxLength": 200
            }
          ],
          "capabilities": {
            "usesNetwork": true,
            "idempotentReference": false,
            "validation": false,
            "ownLabel": false,
            "manualStatus": false,
            "undispatch": false,
            "webhook": false,
            "polling": false,
            "prices": false,
            "supportsExchange": false,
            "connectOnly": true
          }
        }
      ]
    }
  ]
}
```

