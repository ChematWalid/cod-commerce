# Cancel reasons: /cancel-reasons

A business's reasons for cancelling an order (D4113): reads need `orders.view`, writes `store.settings.edit`. `POST /cancel-reasons/suggested` adds the seven suggested reasons once and answers the list; a name is unique per business (409 `order-ops.name-taken`); `DELETE` archives, never deletes, so past orders keep the reason. Every row carries its order count.

### A new business has no cancel reasons: 200, an empty list

```http
GET http://127.0.0.1:23100/cancel-reasons
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Fri, 04 Dec 2026 21:40:32 GMT

[]
```

### Use suggested reasons: 200 with the seven rows (the last one asks for a note)

```http
POST http://127.0.0.1:23100/cancel-reasons/suggested
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e2-u07oft36rZ9wLaIUcDo+w2pPuh8"
date: Fri, 04 Dec 2026 21:40:32 GMT

[
  {
    "id": "254723571996168192",
    "name": "لم يرد على الهاتف",
    "color": "amber",
    "askForNote": false,
    "archived": false,
    "sortOrder": 0,
    "orderCount": 0
  },
  {
    "id": "254723572025528320",
    "name": "غيّر رأيه",
    "color": "blue",
    "askForNote": false,
    "archived": false,
    "sortOrder": 1,
    "orderCount": 0
  },
  {
    "id": "254723572042305536",
    "name": "سعر التوصيل مرتفع",
    "color": "orange",
    "askForNote": false,
    "archived": false,
    "sortOrder": 2,
    "orderCount": 0
  },
  {
    "id": "254723572054888448",
    "name": "طلب وهمي / غير جاد",
    "color": "red",
    "askForNote": false,
    "archived": false,
    "sortOrder": 3,
    "orderCount": 0
  },
  {
    "id": "254723572067471361",
    "name": "طلب مكرر",
    "color": "purple",
    "askForNote": false,
    "archived": false,
    "sortOrder": 4,
    "orderCount": 0
  },
  {
    "id": "254723572088442880",
    "name": "المنتج غير متوفر",
    "color": "teal",
    "askForNote": false,
    "archived": false,
    "sortOrder": 5,
    "orderCount": 0
  },
  {
    "id": "254723572109414400",
    "name": "أخرى",
    "color": "gray",
    "askForNote": true,
    "archived": false,
    "sortOrder": 6,
    "orderCount": 0
  }
]
```

### Asking again changes nothing: the same seven rows

```http
POST http://127.0.0.1:23100/cancel-reasons/suggested
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e2-u07oft36rZ9wLaIUcDo+w2pPuh8"
date: Fri, 04 Dec 2026 21:40:32 GMT

[
  {
    "id": "254723571996168192",
    "name": "لم يرد على الهاتف",
    "color": "amber",
    "askForNote": false,
    "archived": false,
    "sortOrder": 0,
    "orderCount": 0
  },
  {
    "id": "254723572025528320",
    "name": "غيّر رأيه",
    "color": "blue",
    "askForNote": false,
    "archived": false,
    "sortOrder": 1,
    "orderCount": 0
  },
  {
    "id": "254723572042305536",
    "name": "سعر التوصيل مرتفع",
    "color": "orange",
    "askForNote": false,
    "archived": false,
    "sortOrder": 2,
    "orderCount": 0
  },
  {
    "id": "254723572054888448",
    "name": "طلب وهمي / غير جاد",
    "color": "red",
    "askForNote": false,
    "archived": false,
    "sortOrder": 3,
    "orderCount": 0
  },
  {
    "id": "254723572067471361",
    "name": "طلب مكرر",
    "color": "purple",
    "askForNote": false,
    "archived": false,
    "sortOrder": 4,
    "orderCount": 0
  },
  {
    "id": "254723572088442880",
    "name": "المنتج غير متوفر",
    "color": "teal",
    "askForNote": false,
    "archived": false,
    "sortOrder": 5,
    "orderCount": 0
  },
  {
    "id": "254723572109414400",
    "name": "أخرى",
    "color": "gray",
    "askForNote": true,
    "archived": false,
    "sortOrder": 6,
    "orderCount": 0
  }
]
```

### Add a reason of the business's own: 201

```http
POST http://127.0.0.1:23100/cancel-reasons
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Wrong address",
  "color": "pink",
  "askForNote": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"72-4+s6TmDREYnbGos6X4qOGtE3OGs"
date: Fri, 04 Dec 2026 21:40:32 GMT

{
  "name": "Wrong address",
  "color": "pink",
  "askForNote": true,
  "sortOrder": 7,
  "id": "254723573027966976",
  "archived": false
}
```

### The same name again: 409 name-taken

```http
POST http://127.0.0.1:23100/cancel-reasons
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Wrong address",
  "color": "pink"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"70-KuD0xV/Fg0+qAUXxhiOHSngFkWg"
date: Fri, 04 Dec 2026 21:40:32 GMT

{
  "statusCode": 409,
  "code": "order-ops.name-taken",
  "message": "This name is already used.",
  "path": "/cancel-reasons"
}
```

### Edit the reason's colour and note switch: 200

```http
PATCH http://127.0.0.1:23100/cancel-reasons/254723573027966976
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "color": "purple",
  "askForNote": false
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"75-ypXbsPt2fMkTpzwI3J+46X+ssBE"
date: Fri, 04 Dec 2026 21:40:32 GMT

{
  "id": "254723573027966976",
  "name": "Wrong address",
  "color": "purple",
  "askForNote": false,
  "archived": false,
  "sortOrder": 7
}
```

### An empty edit: 400 invalid-input

```http
PATCH http://127.0.0.1:23100/cancel-reasons/254723573027966976
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8e-+up0CDPCNoSGMrl/corirRdmJ3Q"
date: Fri, 04 Dec 2026 21:40:32 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/cancel-reasons/254723573027966976"
}
```

### Archive it: 200, the row stays, archived

```http
DELETE http://127.0.0.1:23100/cancel-reasons/254723573027966976
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"74-kn5YNcIw7L+lgOWTfauSNlkQ2XA"
date: Fri, 04 Dec 2026 21:40:32 GMT

{
  "id": "254723573027966976",
  "name": "Wrong address",
  "color": "purple",
  "askForNote": false,
  "archived": true,
  "sortOrder": 7
}
```

### The list: eight rows, the archived one included, each with its order count

```http
GET http://127.0.0.1:23100/cancel-reasons
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"466-cyIQhF7Ck3R7rWQVJfbaaHL/d/c"
date: Fri, 04 Dec 2026 21:40:33 GMT

[
  {
    "id": "254723571996168192",
    "name": "لم يرد على الهاتف",
    "color": "amber",
    "askForNote": false,
    "archived": false,
    "sortOrder": 0,
    "orderCount": 0
  },
  {
    "id": "254723572025528320",
    "name": "غيّر رأيه",
    "color": "blue",
    "askForNote": false,
    "archived": false,
    "sortOrder": 1,
    "orderCount": 0
  },
  {
    "id": "254723572042305536",
    "name": "سعر التوصيل مرتفع",
    "color": "orange",
    "askForNote": false,
    "archived": false,
    "sortOrder": 2,
    "orderCount": 0
  },
  {
    "id": "254723572054888448",
    "name": "طلب وهمي / غير جاد",
    "color": "red",
    "askForNote": false,
    "archived": false,
    "sortOrder": 3,
    "orderCount": 0
  },
  {
    "id": "254723572067471361",
    "name": "طلب مكرر",
    "color": "purple",
    "askForNote": false,
    "archived": false,
    "sortOrder": 4,
    "orderCount": 0
  },
  {
    "id": "254723572088442880",
    "name": "المنتج غير متوفر",
    "color": "teal",
    "askForNote": false,
    "archived": false,
    "sortOrder": 5,
    "orderCount": 0
  },
  {
    "id": "254723572109414400",
    "name": "أخرى",
    "color": "gray",
    "askForNote": true,
    "archived": false,
    "sortOrder": 6,
    "orderCount": 0
  },
  {
    "id": "254723573027966976",
    "name": "Wrong address",
    "color": "purple",
    "askForNote": false,
    "archived": true,
    "sortOrder": 7,
    "orderCount": 0
  }
]
```

