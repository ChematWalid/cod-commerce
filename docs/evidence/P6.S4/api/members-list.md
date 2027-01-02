# GET /employees

The salary is in the answer only with `team.salaries.view`.

### With `team.salaries.view`

```http
GET http://127.0.0.1:23100/employees?tab=all&search=noview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"229-bXJVjJ+z++m6RyWJx5OhbSifmws"
date: Sat, 02 Jan 2027 09:33:31 GMT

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
      "joinedAt": "2027-01-02T09:33:17.292Z",
      "tab": "active",
      "invitationExpired": false,
      "name": "NoView Member",
      "roles": [
        {
          "id": "265049798053208064",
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
etag: W/"216-Xx6gsGQlJTP8TGXmg0lrfgN5GU8"
date: Sat, 02 Jan 2027 09:33:31 GMT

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
      "joinedAt": "2027-01-02T09:33:17.292Z",
      "tab": "active",
      "invitationExpired": false,
      "name": "NoView Member",
      "roles": [
        {
          "id": "265049798053208064",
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

