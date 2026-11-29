# Export a pricing option as CSV

One row per wilaya in code order, each followed by its stored commune rows, with effective prices; an empty commune cell inherits the wilaya (D3142). UTF-8 with a byte order mark so Excel opens it; the file name carries the option id only. `delivery.pricing.view`. The transcript keeps the first rows, Alger and its first commune; the real file is all of them.

### GET /delivery-fees/:id/export

```http
GET http://127.0.0.1:23100/delivery-fees/<GROUP_COPY>/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: text/csv; charset=utf-8
content-disposition: attachment; filename="delivery-pricing-<GROUP_COPY>.csv"

level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled
wilaya,01,,1200,600,true,true
wilaya,02,,759,440,true,true
wilaya,03,,900,500,true,true
wilaya,16,,850,400,true,true
commune,16,1601,520,300,,
commune,16,1607,520,300,false,
… 7 of 127 lines shown
```

### deliveryFeeGroupCsv(id)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "query ($id: String!) { deliveryFeeGroupCsv(id: $id) { fileName content } }",
  "variables": {
    "id": "<GROUP_COPY>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"fdf-GwVpk9YfTE9Lrjsb5LTN/5EYfXc"

{
  "data": {
    "deliveryFeeGroupCsv": {
      "fileName": "delivery-pricing-<GROUP_COPY>.csv",
      "content": "﻿level,provinceCode,codeOns,homePrice,deskPrice,deliveryEnabled,deskEnabled\r\nwilaya,01,,1200,600,true,true\r\nwilaya,02,,759,440,true,true\r\nwilaya,03,,900,500,true,true\r\nwilaya,16,,850,400,true,true\r\ncommune,16,1601,520,300,,\r\n… 6 of 127 lines shown"
    }
  }
}
```

