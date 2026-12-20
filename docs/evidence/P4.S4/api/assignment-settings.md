# Assignment settings: GET and PUT /orders/assignment-settings

The business-wide settings (D4405): how new orders are handed out (`evenly`, `in-turn`, `nobody`), the reclaim time in working minutes (null switches reclaim off), the most hand-overs before an order is flagged, and the working week in the business's time zone. Read with `orders.view`, written with `store.settings.edit` on every live store; the defaults (mode `nobody`, reclaim off, Saturday to Thursday 09:00 to 18:00) answer until the first save. A body the schema refuses is 422 `distribution.invalid-input`, a reclaim time longer than the week's working time 422 `distribution.reclaim-exceeds-week`.

### The defaults before the first save: mode nobody, reclaim off, three hand-overs

```http
GET http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1bd-CchJbGaJOGc2UKYEzjKfvW3dZec"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "mode": "nobody",
  "reclaimMinutes": null,
  "maxHops": 3,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}
```

### Save: evenly, two hand-overs, Sunday worked in two ranges, reclaim still off

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "evenly",
  "reclaimMinutes": null,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1dd-Jc62unahsWPa//uqJf9HYOWmrz4"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "mode": "evenly",
  "reclaimMinutes": null,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}
```

### Read back what was saved

```http
GET http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1dd-Jc62unahsWPa//uqJf9HYOWmrz4"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "mode": "evenly",
  "reclaimMinutes": null,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}
```

### A reclaim time of 4 minutes: 422 invalid-input

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "evenly",
  "reclaimMinutes": 4,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8a-7PO5PX8VzQuQHKYX32BOuCLXHt8"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "statusCode": 422,
  "code": "distribution.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/assignment-settings"
}
```

### A reclaim time of 120 minutes in a week that works 60: 422 reclaim-exceeds-week

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "evenly",
  "reclaimMinutes": 120,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": []
      },
      {
        "day": 1,
        "ranges": []
      },
      {
        "day": 2,
        "ranges": []
      },
      {
        "day": 3,
        "ranges": []
      },
      {
        "day": 4,
        "ranges": []
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "10:00"
          }
        ]
      }
    ]
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"b1-MME7WwUlBE/Ng9bhr/hCHRDoE1Q"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "statusCode": 422,
  "code": "distribution.reclaim-exceeds-week",
  "message": "The reclaim time is longer than the working hours of a whole week.",
  "path": "/orders/assignment-settings"
}
```

### Karim (orders editor, no settings permission): reads, but cannot write: 403

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "in-turn",
  "reclaimMinutes": null,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"85-zJNyErAkqTgg4BTVmSycrzvZkVI"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T09:42:13.800Z",
  "path": "/orders/assignment-settings"
}
```

### Nothing changed by the refused writes

```http
GET http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1dd-Jc62unahsWPa//uqJf9HYOWmrz4"
date: Sun, 20 Dec 2026 09:42:13 GMT

{
  "mode": "evenly",
  "reclaimMinutes": null,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}
```

