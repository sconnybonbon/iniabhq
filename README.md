# INIAB × Munger — report terminal

A private, static report hub for INIAB × Munger committee stock analyses. No build step, no framework, no server — just HTML/CSS/JS reading JSON. Hosted on Cloudflare Pages, gated with Cloudflare Access.

## Structure

```
index.html            # app shell (header, footer, mount point)
assets/
  styles.css          # all styling (single dark theme)
  app.js              # renderer: library + report + framework views, hash router
data/
  index.json          # ordered list of report ids -> controls what shows & the order
  reports/
    <id>.json         # one file per report (the unit you add)
```

The page loads `data/index.json`, then fetches each `data/reports/<id>.json`. The dashboard, filters and 200WMA stats are all computed from those files.

## Add a report (the whole workflow)

1. Drop a new file `data/reports/<id>.json` (schema below).
2. Add its `id` to `data/index.json` (position = order in the library).
3. Commit + push. Cloudflare Pages redeploys in ~30s. New card + report page appear automatically.

Set `"status": "draft"` to show a DRAFT tag, `"final"` for a published report, `"watch"` for a name not yet scored (`core/apex/asym: null`).

### Report schema

| field | type | notes |
|---|---|---|
| `id` | string | slug, matches filename (e.g. `idxx`) |
| `tk` | string | exchange:ticker (e.g. `ASX:NVL`) |
| `name`, `sector` | string | |
| `date` | string | free text (e.g. `Dec 2026 · DRAFT`) |
| `price`, `cur` | string | `"—"` if unknown; `cur` is `AUD`/`USD` |
| `status` | string | `final` · `draft` · `watch` |
| `tier` | string | display label (e.g. `High Conviction`) |
| `tc` | string | tier colour: `hi` · `high` · `watch` · `out` · `pending` |
| `core` `apex` `asym` | number\|null | scores out of 100 / 40 / 25 |
| `wma` | number\|null | % vs 200WMA (negative = below) |
| `slope` | string\|null | `rising` · `flat` · `falling` |
| `conf` | string | 200WMA confidence (`HIGH`/`MED`/`EST`/`N/A`) |
| `thesis`, `one` | string | exec thesis / one-line thesis |
| `whyCore` `whyApex` `whyAsym` | string[] | bullet points |
| `q1` `q2` `knockout` `payoff` `fv` | string | headline block |

## Deploy — Cloudflare Pages (static, no build)

1. Cloudflare → **Workers & Pages → Create application → Pages → Connect to Git**.
2. Pick `sconnybonbon/iniabhq`, branch `main`.
3. Build settings: **Framework preset = None**, **Build command = (blank)**, **Build output directory = `/`**.
4. Save & Deploy → you get `iniabhq.pages.dev`.
5. **Custom domains → Add** `iniabhq.com` (DNS auto-created; the zone is already on Cloudflare).

## Gate it — Cloudflare Access (login)

1. Cloudflare **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Domain: `iniabhq.com` (add `iniabhq.pages.dev` too).
3. Policy: **Allow**, selector **Emails**, value = your email. Login method: **One-time PIN** (or Google).
4. Save. The whole site now requires your email to open. Free up to 50 users.

Membership later = widen the Access policy (an email group), or swap the gate for Access + Stripe / a hosted auth provider. The site itself does not change.

> Not financial advice. General information only.
