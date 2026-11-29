# Import a CSV into a pricing option

A dry run (the default) lists what the file would change and the rows it refuses and writes nothing; the apply writes it in one go and only when no row is refused (D3142). REST takes the raw body with `Content-Type: text/csv` (any other type is refused before the body is read, D3143); GraphQL takes a multipart `Upload`. Run on the copy with the export edited in three rows: Batna (05) home 880, Biskra (06) delivery off, Alger-Centre home 650. `delivery.pricing.edit`.

### POST /delivery-fees/:id/import?dryRun=true (the file's changed rows shown)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/import?dryRun=true
Content-Type: text/csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled
wilaya,05,,880,400,true,true
wilaya,06,,790,400,false,true
commune,16,1601,650,300,,
… 4 of 127 lines shown

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2fe-u6EFsMaIP2zSOCZckB9IUG71HdU"

{
  "dryRun": true,
  "applied": false,
  "rows": 126,
  "changes": [
    {
      "level": "wilaya",
      "provinceCode": "05",
      "codeOns": null,
      "before": {
        "homePrice": 850,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      },
      "after": {
        "homePrice": 880,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      }
    },
    {
      "level": "wilaya",
      "provinceCode": "06",
      "codeOns": null,
      "before": {
        "homePrice": 790,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      },
      "after": {
        "homePrice": 790,
        "deskPrice": 400,
        "deliveryEnabled": false,
        "deskEnabled": true
      }
    },
    {
      "level": "commune",
      "provinceCode": "16",
      "codeOns": 1601,
      "before": {
        "homePrice": 520,
        "deskPrice": 300,
        "deliveryEnabled": null,
        "deskEnabled": null
      },
      "after": {
        "homePrice": 650,
        "deskPrice": 300,
        "deliveryEnabled": null,
        "deskEnabled": null
      }
    }
  ],
  "issues": [],
  "totalIssues": 0,
  "group": null
}
```

### POST /delivery-fees/:id/import?dryRun=false (the same file)

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/import?dryRun=false
Content-Type: text/csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled
wilaya,05,,880,400,true,true
wilaya,06,,790,400,false,true
commune,16,1601,650,300,,
… 4 of 127 lines shown

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5414-z4XugpyYv1SD3+435lfnl9Bj68g"

{
  "dryRun": false,
  "applied": true,
  "rows": 126,
  "changes": [
    {
      "level": "wilaya",
      "provinceCode": "05",
      "codeOns": null,
      "before": {
        "homePrice": 850,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      },
      "after": {
        "homePrice": 880,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      }
    },
    {
      "level": "wilaya",
      "provinceCode": "06",
      "codeOns": null,
      "before": {
        "homePrice": 790,
        "deskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true
      },
      "after": {
        "homePrice": 790,
        "deskPrice": 400,
        "deliveryEnabled": false,
        "deskEnabled": true
      }
    },
    {
      "level": "commune",
      "provinceCode": "16",
      "codeOns": 1601,
      "before": {
        "homePrice": 520,
        "deskPrice": 300,
        "deliveryEnabled": null,
        "deskEnabled": null
      },
      "after": {
        "homePrice": 650,
        "deskPrice": 300,
        "deliveryEnabled": null,
        "deskEnabled": null
      }
    }
  ],
  "issues": [],
  "totalIssues": 0,
  "group": {
    "id": "<GROUP_COPY>",
    "name": "نسخة من خيار التسعير",
    "carrierId": null,
    "chargeOverweight": true,
    "overweightAllowanceKg": 5,
    "overweightRate": 50,
    "isPlatformDefault": false,
    "createdAt": "2026-11-28T12:12:52.570Z",
    "updatedAt": "2026-11-28T12:12:55.184Z",
    "rates": [
      {
        "provinceCode": "01",
        "homePrice": 1200,
        "deskPrice": 600,
        "baseHomePrice": 1100,
        "baseDeskPrice": 600,
        "deliveryEnabled": true,
        "deskEnabled": true,
        "overridden": true
      },
      {
        "provinceCode": "02",
        "homePrice": 759,
        "deskPrice": 440,
        "baseHomePrice": 690,
        "baseDeskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true,
        "overridden": true
      },
      {
        "provinceCode": "05",
        "homePrice": 880,
        "deskPrice": 400,
        "baseHomePrice": 850,
        "baseDeskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true,
        "overridden": true
      },
      {
        "provinceCode": "06",
        "homePrice": 790,
        "deskPrice": 400,
        "baseHomePrice": 790,
        "baseDeskPrice": 400,
        "deliveryEnabled": false,
        "deskEnabled": true,
        "overridden": false
      },
      {
        "provinceCode": "07",
        "homePrice": 950,
        "deskPrice": 500,
        "baseHomePrice": 950,
        "baseDeskPrice": 500,
        "deliveryEnabled": true,
        "deskEnabled": true,
        "overridden": false
      },
      {
        "provinceCode": "16",
        "homePrice": 850,
        "deskPrice": 400,
        "baseHomePrice": 500,
        "baseDeskPrice": 400,
        "deliveryEnabled": true,
        "deskEnabled": true,
        "overridden": true
      }
    ],
    "communeRates": [
      {
        "codeOns": 1601,
        "provinceCode": "16",
        "homePrice": 650,
        "deskPrice": 300,
        "baseHomePrice": null,
        "baseDeskPrice": null,
        "deliveryEnabled": null,
        "deskEnabled": null,
        "overridden": true
      },
      {
        "codeOns": 1602,
        "provinceCode": "16",
        "homePrice": 520,
        "deskPrice": 300,
        "baseHomePrice": null,
        "baseDeskPrice": null,
        "deliveryEnabled": null,
        "deskEnabled": null,
        "overridden": true
      },
      {
        "codeOns": 1603,
        "provinceCode": "16",
        "homePrice": 520,
        "deskPrice": 300,
        "baseHomePrice": null,
        "baseDeskPrice": null,
        "deliveryEnabled": null,
        "deskEnabled": null,
        "overridden": true
      }
    ],
    "ratesShown": "6 of 69",
    "communeRatesShown": "3 of 57"
  }
}
```

### POST /delivery-fees/:id/import with Content-Type: text/plain: 400

```http
POST http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/import?dryRun=true
Content-Type: text/plain
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled
wilaya,05,,880,400,true,true
wilaya,06,,790,400,false,true
commune,16,1601,650,300,,
… 4 of 127 lines shown

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"ce-5nlkZDDmaPN1wCzL+7KFhoOsYhE"

{
  "statusCode": 400,
  "code": "delivery-pricing.csv-invalid-file",
  "message": "The file is not a pricing CSV: save it as CSV UTF-8 with the columns of an export.",
  "path": "/delivery-fees/<GROUP_COPY>/import"
}
```

### importDeliveryFeeGroupCsv (dryRun: true)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: multipart/form-data; boundary=[…]
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
apollo-require-preflight: true

operations: {"query":"mutation ($groupId: String!, $file: Upload!, $dryRun: Boolean!) { importDeliveryFeeGroupCsv(groupId: $groupId, file: $file, dryRun: $dryRun) { dryRun applied rows totalIssues issues { row column issue } changes { level provinceCode codeOns before { homePrice deskPrice deliveryEnabled deskEnabled } after { homePrice deskPrice deliveryEnabled deskEnabled } } group { id name } } }","variables":{"groupId":"<GROUP_COPY>","file":null,"dryRun":true}}
map: {"0":["variables.file"]}
0: pricing.csv (text/csv), the changed rows: level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled|wilaya,07,,950,450,true,true|… 2 of 127 lines shown

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"166-ARruL14CIIpzxCqRe9LJRRRILuE"

{
  "data": {
    "importDeliveryFeeGroupCsv": {
      "dryRun": true,
      "applied": false,
      "rows": 126,
      "totalIssues": 0,
      "issues": [],
      "changes": [
        {
          "level": "wilaya",
          "provinceCode": "07",
          "codeOns": null,
          "before": {
            "homePrice": 950,
            "deskPrice": 500,
            "deliveryEnabled": true,
            "deskEnabled": true
          },
          "after": {
            "homePrice": 950,
            "deskPrice": 450,
            "deliveryEnabled": true,
            "deskEnabled": true
          }
        }
      ],
      "group": null
    }
  }
}
```

### importDeliveryFeeGroupCsv (dryRun: false)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: multipart/form-data; boundary=[…]
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
apollo-require-preflight: true

operations: {"query":"mutation ($groupId: String!, $file: Upload!, $dryRun: Boolean!) { importDeliveryFeeGroupCsv(groupId: $groupId, file: $file, dryRun: $dryRun) { dryRun applied rows totalIssues issues { row column issue } changes { level provinceCode codeOns before { homePrice deskPrice deliveryEnabled deskEnabled } after { homePrice deskPrice deliveryEnabled deskEnabled } } group { id name } } }","variables":{"groupId":"<GROUP_COPY>","file":null,"dryRun":false}}
map: {"0":["variables.file"]}
0: pricing.csv (text/csv), the same file

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"1ac-mXK1Z++XCQI89BwGZSyMPLl51bs"

{
  "data": {
    "importDeliveryFeeGroupCsv": {
      "dryRun": false,
      "applied": true,
      "rows": 126,
      "totalIssues": 0,
      "issues": [],
      "changes": [
        {
          "level": "wilaya",
          "provinceCode": "07",
          "codeOns": null,
          "before": {
            "homePrice": 950,
            "deskPrice": 500,
            "deliveryEnabled": true,
            "deskEnabled": true
          },
          "after": {
            "homePrice": 950,
            "deskPrice": 450,
            "deliveryEnabled": true,
            "deskEnabled": true
          }
        }
      ],
      "group": {
        "id": "<GROUP_COPY>",
        "name": "نسخة من خيار التسعير"
      }
    }
  }
}
```

### importDeliveryFeeGroupCsv (dryRun: true) with a refused row: listed, nothing quoted back

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: multipart/form-data; boundary=[…]
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
apollo-require-preflight: true

operations: {"query":"mutation ($groupId: String!, $file: Upload!, $dryRun: Boolean!) { importDeliveryFeeGroupCsv(groupId: $groupId, file: $file, dryRun: $dryRun) { dryRun applied rows totalIssues issues { row column issue } changes { level provinceCode codeOns before { homePrice deskPrice deliveryEnabled deskEnabled } after { homePrice deskPrice deliveryEnabled deskEnabled } } group { id name } } }","variables":{"groupId":"<GROUP_COPY>","file":null,"dryRun":true}}
map: {"0":["variables.file"]}
0: pricing.csv (text/csv), Batna's homePrice is not a number

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"19c-MlAVly9UmQbYldN0QU0aJX3I8so"

{
  "data": {
    "importDeliveryFeeGroupCsv": {
      "dryRun": true,
      "applied": false,
      "rows": 126,
      "totalIssues": 1,
      "issues": [
        {
          "row": 6,
          "column": "homePrice",
          "issue": "invalid-price"
        }
      ],
      "changes": [
        {
          "level": "wilaya",
          "provinceCode": "07",
          "codeOns": null,
          "before": {
            "homePrice": 950,
            "deskPrice": 450,
            "deliveryEnabled": true,
            "deskEnabled": true
          },
          "after": {
            "homePrice": 950,
            "deskPrice": 500,
            "deliveryEnabled": true,
            "deskEnabled": true
          }
        }
      ],
      "group": null
    }
  }
}
```

### importDeliveryFeeGroupCsv (dryRun: false) with a refused row: refused, nothing written

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: multipart/form-data; boundary=[…]
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
apollo-require-preflight: true

operations: {"query":"mutation ($groupId: String!, $file: Upload!, $dryRun: Boolean!) { importDeliveryFeeGroupCsv(groupId: $groupId, file: $file, dryRun: $dryRun) { dryRun applied rows totalIssues issues { row column issue } changes { level provinceCode codeOns before { homePrice deskPrice deliveryEnabled deskEnabled } after { homePrice deskPrice deliveryEnabled deskEnabled } } group { id name } } }","variables":{"groupId":"<GROUP_COPY>","file":null,"dryRun":false}}
map: {"0":["variables.file"]}
0: pricing.csv (text/csv), the same file

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"f1-+A5L31ePCb9JtWMMWVV/K7xSTDU"

{
  "errors": [
    {
      "message": "Some rows of the file are not valid: check them with a preview first.",
      "locations": [
        {
          "line": 1,
          "column": 67
        }
      ],
      "path": [
        "importDeliveryFeeGroupCsv"
      ],
      "extensions": {
        "code": "delivery-pricing.csv-invalid-rows"
      }
    }
  ],
  "data": null
}
```

