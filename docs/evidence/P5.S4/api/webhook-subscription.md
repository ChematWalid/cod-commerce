# GET /webhooks/:provider/:accountKey

The carrier's subscription check: the token is echoed as plain text for a known account's address (D5413).

### The check: its token

```http
GET http://127.0.0.1:23100/webhooks/yalidine/<WEBHOOK_KEY_OK>?subscribe=1&crc_token=synthetic_crc-01

HTTP/1.1 200 OK
x-content-type-options: nosniff
cache-control: no-store
content-type: text/plain; charset=utf-8
etag: W/"10-LIHkCU0CRarKTzKLKh9Wp4ZuGDE"

synthetic_crc-01
```

### An unknown address: 404

```http
GET http://127.0.0.1:23100/webhooks/yalidine/00000000000000000000000000000000?subscribe=1&crc_token=synthetic_crc-01

HTTP/1.1 404 Not Found
x-content-type-options: nosniff
cache-control: no-store
```

### A token we do not echo: 404

```http
GET http://127.0.0.1:23100/webhooks/yalidine/<WEBHOOK_KEY_OK>?subscribe=1&crc_token=%3Cb%3E

HTTP/1.1 404 Not Found
x-content-type-options: nosniff
cache-control: no-store
```

