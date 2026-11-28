# k6 smoke: demo.localhost

| Metric | Values |
|---|---|
| http_reqs | count 16, rate 7.73/s |
| http_req_failed | 0.00 % |
| checks | 100.00 % |
| http_req_duration | med 61.5 ms, p(95) 431.8 ms, p(99) 786.6 ms, max 875.3 ms |
| server_errors | count 0, rate 0.00/s |
| iterations | count 3, rate 1.45/s |

| Threshold | Expression | Verdict |
|---|---|---|
| checks | `rate==1` | passed |
| server_errors | `count==0` | passed |
| http_req_failed | `rate==0` | passed |
| http_req_duration | `p(95)<2000` | passed |
