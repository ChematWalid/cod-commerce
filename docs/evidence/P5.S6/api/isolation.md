# Another business on these accounts

Every account id of the demo business answers the second business like an unknown one: 404.

### Read: 404

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_ZR>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-0HhrEwDHE2uBWE5I5HZtwoHgpwE"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_ZR>"
}
```

### Rename: 404

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_ZR>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Taken over"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-0HhrEwDHE2uBWE5I5HZtwoHgpwE"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_ZR>"
}
```

### Delete: 404

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_ZR>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-0HhrEwDHE2uBWE5I5HZtwoHgpwE"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_ZR>"
}
```

### Read: 404

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_MAYSTRO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-sCRfVImXwiLJEBFt6MVZZmpqN+w"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_MAYSTRO>"
}
```

### Rename: 404

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_MAYSTRO>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Taken over"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-sCRfVImXwiLJEBFt6MVZZmpqN+w"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_MAYSTRO>"
}
```

### Delete: 404

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_MAYSTRO>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-sCRfVImXwiLJEBFt6MVZZmpqN+w"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_MAYSTRO>"
}
```

### Read: 404

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_NOEST>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-MNiGQK05Sq0S9WQKtxV3GUo5ICY"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_NOEST>"
}
```

### Rename: 404

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_NOEST>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Taken over"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-MNiGQK05Sq0S9WQKtxV3GUo5ICY"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_NOEST>"
}
```

### Delete: 404

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_NOEST>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-MNiGQK05Sq0S9WQKtxV3GUo5ICY"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_NOEST>"
}
```

### Dispatch with it: 404

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847227868123136"
  ],
  "agentId": "<ACCOUNT_ZR>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"80-/qxgw7qcoY5VO1R+1+CxYl039tk"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/orders/dispatch"
}
```

