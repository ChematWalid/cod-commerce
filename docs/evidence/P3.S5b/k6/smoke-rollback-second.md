# k6 smoke: second.localhost

| Metric | Values |
|---|---|
| http_reqs | count 16, rate 19.60/s |
| http_req_failed | 0.00 % |
| checks | 100.00 % |
| http_req_duration | med 46.3 ms, p(95) 129.3 ms, p(99) 145.4 ms, max 149.4 ms |
| server_errors | count 0, rate 0.00/s |
| iterations | count 3, rate 3.67/s |

| Threshold | Expression | Verdict |
|---|---|---|
| http_req_duration | `p(95)<2000` | passed |
| http_req_failed | `rate==0` | passed |
| server_errors | `count==0` | passed |
| checks | `rate==1` | passed |
