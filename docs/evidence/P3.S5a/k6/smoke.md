# k6 smoke: demo.localhost

| Metric | Values |
|---|---|
| http_reqs | count 16, rate 27.48/s |
| http_req_failed | 0.00 % |
| checks | 100.00 % |
| http_req_duration | med 33.1 ms, p(95) 85.3 ms, p(99) 170.4 ms, max 191.7 ms |
| server_errors | count 0, rate 0.00/s |
| iterations | count 3, rate 5.15/s |

| Threshold | Expression | Verdict |
|---|---|---|
| http_req_duration | `p(95)<2000` | passed |
| server_errors | `count==0` | passed |
| checks | `rate==1` | passed |
| http_req_failed | `rate==0` | passed |
