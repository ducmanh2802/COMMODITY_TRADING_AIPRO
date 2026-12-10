# Yahoo chart fixture (T30)

`ZC_F_5d_1d.json` is an unmodified copy of one real response, used by `server/providers/yahooAdapter.test.ts`.

- URL: `https://query1.finance.yahoo.com/v8/finance/chart/ZC%3DF?range=5d&interval=1d`
- Fetched: 2026-11-17T18:08:02Z (UTC), anonymous request with a generic User-Agent
- Returned: `exchangeName` CBT (CBOT), `currency` USX (US cents), `regularMarketPrice` 448.75,
  `regularMarketTime` 1794938279 (2026-11-17T17:57:59Z), 4 daily bars dated 05:00Z (midnight New York).

Yahoo data is UNOFFICIAL and for personal use only; this fixture exists solely for tests.

`ZC_F_5d_15m.json`: one real intraday response (used by `server/services/sessions/sessions.test.ts`).

- URL: `https://query1.finance.yahoo.com/v8/finance/chart/ZC%3DF?range=5d&interval=15m`
- Fetched: 2026-11-23 ~14:00Z, anonymous request with a generic User-Agent; exchangeName CBT, currency USX.
- Contains null bars and a final in-progress bar; the parser must drop both.

TIO_F_1mo_1d.json, BZ_F_1mo_1d.json, CT_F_1mo_1d.json: real responses fetched 2026-12-10 ~11:15Z from the same chart endpoint (range=1mo&interval=1d). TIO meta.regularMarketPrice (161.91) is a stale 2021 trade; daily bars are current.
