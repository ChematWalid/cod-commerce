# k6 constant load: demo.localhost, 10/s for 300s

| Metric | Values |
|---|---|
| http_reqs | count 2996, rate 9.98/s |
| http_req_failed | 0.00 % |
| checks | 100.00 % |
| http_req_duration | med 47.1 ms, p(95) 152.6 ms, p(99) 589.5 ms, max 1726.5 ms |
| server_errors | count 0, rate 0.00/s |
| iterations | count 2995, rate 9.98/s |

| Threshold | Expression | Verdict |
|---|---|---|
| http_req_failed | `rate<0.01` | passed |
| server_errors | `count==0` | passed |
| http_req_duration | `p(95)<3000` | passed |
| checks | `rate>0.99` | passed |
| dropped_iterations | `count==0` | FAILED |
