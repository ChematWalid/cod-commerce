# POST /orders with 200 different packed products

The most an order may hold (`MAX_ORDER_PACKED_PRODUCTS`), in 20 packs. Measured once on the runner, from the request to the answer; no limit is asserted. The bodies are left out for their size.

### The time it took

```console
$ POST /orders/quote, then POST /orders
quoted in 1918 ms
placed in 7250 ms (201, 200 products recorded)
```

