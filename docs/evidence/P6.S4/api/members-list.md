# GET /employees

The salary is in the answer only with `team.salaries.view`.

### With `team.salaries.view`

```http
GET http://127.0.0.1:23100/employees?tab=all&search=noview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"229-VbatF0+6Hg1Ey1LcUA1h7Q4HPIo"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "items": [
    {
      "id": "<MEMBER>",
      "administratorId": "6",
      "email": "noview@demo.example.test",
      "firstName": "NoView",
      "lastName": "Member",
      "status": "active",
      "commissionConfigIds": [],
      "baseSalary": 47300,
      "maxOpenOrders": null,
      "receivingOrders": true,
      "invitedAt": null,
      "joinedAt": "2027-01-01T19:24:06.770Z",
      "tab": "active",
      "invitationExpired": false,
      "name": "NoView Member",
      "roles": [
        {
          "id": "264836096020455424",
          "name": "Demo no view"
        }
      ],
      "storeAccess": "all",
      "storeIds": [],
      "storeNames": [],
      "ordersCount": 0
    }
  ],
  "counts": {
    "all": 1,
    "active": 1,
    "pending": 0,
    "inactive": 0
  },
  "total": 1
}
```

### Without it: the field is absent

```http
GET http://127.0.0.1:23100/employees?tab=all&search=noview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"216-Nmyoqu76FIbNCzhT//MDXP/71fk"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "items": [
    {
      "id": "<MEMBER>",
      "administratorId": "6",
      "email": "noview@demo.example.test",
      "firstName": "NoView",
      "lastName": "Member",
      "status": "active",
      "commissionConfigIds": [],
      "maxOpenOrders": null,
      "receivingOrders": true,
      "invitedAt": null,
      "joinedAt": "2027-01-01T19:24:06.770Z",
      "tab": "active",
      "invitationExpired": false,
      "name": "NoView Member",
      "roles": [
        {
          "id": "264836096020455424",
          "name": "Demo no view"
        }
      ],
      "storeAccess": "all",
      "storeIds": [],
      "storeNames": [],
      "ordersCount": 0
    }
  ],
  "counts": {
    "all": 1,
    "active": 1,
    "pending": 0,
    "inactive": 0
  },
  "total": 1
}
```

