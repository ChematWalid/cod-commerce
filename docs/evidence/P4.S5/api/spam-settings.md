# GET and PUT /spam/settings

A store's protection level (off, standard, strict), its daily summary on/off, local time and timezone (D4505); the thresholds per level are data (`levels.json`). A store that saved nothing reads the defaults (standard, summary on at 20:00 Africa/Algiers). `?storeId=` names the store, else the request's active store. Reads need `orders.spam.view`, writes `orders.spam.manage`; level Off disables only spam's own reasons (D4514).

### The Arabic store's settings before any save: the defaults

```http
GET http://127.0.0.1:23100/spam/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5c-xWcpVSuYANl1+yJNxYD/d8aF6V4"

{
  "level": "standard",
  "summaryEnabled": true,
  "summaryTime": "20:00",
  "timezone": "Africa/Algiers"
}
```

### Save strict

```http
PUT http://127.0.0.1:23100/spam/settings
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "level": "strict",
  "summaryEnabled": true,
  "summaryTime": "20:00",
  "timezone": "Africa/Algiers"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5a-wa1yKYOFQ0pxaeOToNzIVXq5xKU"

{
  "level": "strict",
  "summaryEnabled": true,
  "summaryTime": "20:00",
  "timezone": "Africa/Algiers"
}
```

### Read back: strict

```http
GET http://127.0.0.1:23100/spam/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5a-wa1yKYOFQ0pxaeOToNzIVXq5xKU"

{
  "level": "strict",
  "summaryEnabled": true,
  "summaryTime": "20:00",
  "timezone": "Africa/Algiers"
}
```

### An unknown level: 400 with the field paths, never the values

```http
PUT http://127.0.0.1:23100/spam/settings
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "level": "paranoid",
  "summaryEnabled": true,
  "summaryTime": "20:00",
  "timezone": "Africa/Algiers"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"30-U3cwOJKpCVDYthb/Fq86uchh9hY"

{
  "code": "spam.invalid-input",
  "fields": [
    "level"
  ]
}
```

