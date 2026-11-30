# FotMob coverage, 2025/26

**Not measured yet: gate 1 stopped on network access, not on FotMob's data.**
`node tools/counter-data/build.js` replaces this file with the real report on its
first run with network access to `www.fotmob.com`.

Attempted 2026-11-30 from the Claude Code cloud sandbox that wrote the pipeline.
Its egress proxy allows only listed hosts and refused the tunnel before any
request reached FotMob:

| Request | Result |
|---|---|
| `curl https://www.fotmob.com/api/data/leagues?id=47&season=2025/2026` | `curl: (56) CONNECT tunnel failed, response 403` |
| `curl https://www.fotmob.com/` | `curl: (56) CONNECT tunnel failed, response 403` |
| `curl https://www.fotmob.com/match/1` | HTTP 000 (tunnel refused) |
| `node tools/counter-data/build.js --season 2025 --full --calibrate` | exit 1, `TypeError: fetch failed` (`Request was cancelled`), nothing written |
| `raw.githubusercontent.com/.../vaastav/.../2025-26/teams.csv` and `2026-27/teams.csv` | HTTP 200 (club lists reachable) |

So none of these is confirmed yet: league id 47, the `2025/2026` season format,
whether `/api/data/*` needs a header, the `situation` enum, the own-goal flag,
the xG field name (`expectedGoals` or `xg`), or the 105 x 68 coordinate frame.
The 2026/27 single-match check was not run for the same reason.
