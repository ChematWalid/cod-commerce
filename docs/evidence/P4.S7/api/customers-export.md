# GET /customers/export

The list's matches as CSV (default) or xlsx, capped at 10 000 rows; `x-export-truncated` says whether the cap cut the file. Same filters and the same phone masking as the list; cells that start like a formula are guarded.

### The Repeat view as CSV: a header row and 9 customers

```http
GET http://127.0.0.1:23100/customers/export?view=repeat&sort=orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
x-export-truncated: false
content-type: text/csv
content-disposition: attachment; filename="customers.csv"

name,phone,wilaya,commune,orders,in_progress,delivered,returned,cancelled,spent,first_order_at,last_order_at,blocked
Lila Cherif,'+213555010005,16,1601,4,3,0,1,0,0,2026-12-20T06:14:50.902Z,2026-12-20T06:14:54.230Z,no
Hakim Larbi,'+213777020002,16,1601,3,2,0,1,0,0,2026-12-20T06:15:05.268Z,2026-12-20T06:15:07.820Z,no
Fares Bouzid,'+213777010008,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:59.546Z,2026-12-20T06:15:03.118Z,no
Nadia Saidi,'+213555010007,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:57.165Z,2026-12-20T06:14:58.198Z,no
Omar Brahimi,'+213666010006,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:55.122Z,2026-12-20T06:14:56.478Z,no
Amina Benali,'+213555010001,16,1601,3,0,2,1,0,17000,2026-12-20T06:14:42.517Z,2026-12-20T06:14:44.137Z,no
Rachid Amrani,'+213555020001,16,1601,2,0,2,0,0,17000,2026-12-20T06:15:09.346Z,2026-12-20T06:15:14.630Z,no
Karim Messaoudi,'+213777010004,16,1601,2,0,0,2,0,0,2026-12-20T06:14:49.158Z,2026-12-20T06:14:50.041Z,no
Samia Kaci,'+213666010003,16,1601,2,1,1,0,0,10100,2026-12-20T06:14:45.859Z,2026-12-20T06:14:48.074Z,no
```

### Every customer as xlsx (the bytes are summarised)

```http
GET http://127.0.0.1:23100/customers/export?format=xlsx
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
x-export-truncated: false
content-type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
content-disposition: attachment; filename="customers.xlsx"

<xlsx, 6976 bytes>
```

