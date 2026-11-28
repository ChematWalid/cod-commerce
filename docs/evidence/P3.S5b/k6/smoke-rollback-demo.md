# k6 smoke: demo.localhost

| Metric | Values |
|---|---|
| http_reqs | count 16, rate 8.77/s |
| http_req_failed | 0.00 % |
| checks | 100.00 % |
| http_req_duration | med 47.7 ms, p(95) 582.1 ms, p(99) 657.7 ms, max 676.7 ms |
| server_errors | count 0, rate 0.00/s |
| iterations | count 3, rate 1.64/s |

| Threshold | Expression | Verdict |
|---|---|---|
| http_req_failed | `rate==0` | passed |
| http_req_duration | `p(95)<2000` | passed |
| checks | `rate==1` | passed |
| server_errors | `count==0` | passed |
