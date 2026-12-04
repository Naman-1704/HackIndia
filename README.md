<div align="center">

# Certificate Agent

**Animated, individually unique, instantly verifiable certificates for hackathons and events.**
Upload a results sheet, get a personalised looping certificate for every participant, each with its own ID, QR code, public verification page and a one-click LinkedIn share.

![Node](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/express-5-000000?logo=express)
![License](https://img.shields.io/badge/license-MIT-orange)
![Size](https://img.shields.io/badge/every%20file-%3C%203%20MB-green)
![Works offline](https://img.shields.io/badge/AI%20key-optional-blue)

<img src="docs/screenshots/preview.gif" alt="Animated certificate: light sweep, glowing border, name, achievement and final rank revealed in sequence" width="300">

*Built for HackIndia, problem statement PS-01: "The Certificate Agent – Animated Achievement & Verification System".*

</div>

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Using it](#using-it)
- [How it works](#how-it-works)
- [The 3 MB size gate](#the-3-mb-size-gate)
- [Verification and security](#verification-and-security)
- [Where AI is used](#where-ai-is-used)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Honest limitations](#honest-limitations)
- [Credits and license](#credits-and-license)

## What it does

| Requirement from the problem statement | How it is met |
|---|---|
| Personalised, animated certificate | An 8-second seamless loop: left-to-right light sweep, glowing animated border, animated gradient, then name, achievement and final rank revealed one after another |
| Unique verification ID + QR code | IDs like `HI26-WIN-XXXX-XXXX-C` with a check character, an HMAC signature and a QR code printed on every certificate |
| Public verification page | `/verify/<ID>` shows live status: valid, revoked, tampered, not found or malformed. No personal data such as email is shown |
| Bulk generation | Upload CSV or Excel. A two-lane queue renders stills first (about 30 s for 37 certificates), then the videos |
| One-click download | MP4, animated WebP, GIF, PNG, PDF, and a ZIP of everything organised by tier |
| LinkedIn sharing | Share link, "Add to profile" deep link, AI-written caption, MP4 download and the native Web Share sheet |
| File size under 3 MB | A render pipeline with a size gate. The MP4s in the demo run are 1.06 to 1.44 MB |
| HackIndia orange and green, not only dark | Light and dark themes, both built on the brand colours |
| Smooth loop | Frame 0 and the last frame match to within 6/255, checked by a script |

### Beyond the brief

- **Every certificate looks different.** A PRNG seeded by the ID chooses one of 5 background patterns (guilloche, rays, wave lines, constellation, hex grid), 4 palettes, 5 badge styles and an identicon fingerprint. Tier colours stay constant so rank is still readable at a glance.
- **An agent that reads messy spreadsheets.** It maps columns, spots duplicates, bad emails and empty names, and shows you a review before anything is generated.
- **Chat control.** Ask it "show all winners", "regenerate Rohan's certificate" or "email everyone". Risky actions (revoke, email all) wait for your Confirm click.
- **Hindi and other Devanagari names** render correctly, shaped with fontkit and drawn as vector outlines.
- **Works with no API key.** Every AI feature has a rule-based fallback.
- **Open Badges-style credential JSON** for each certificate.
- **Insights tab** with the file-size proof, views, downloads, shares, AI token counts and an audit log.

## Screenshots

<table>
<tr>
<td width="50%"><b>Dashboard and gallery</b><br><img src="docs/screenshots/01-dashboard-gallery.png" alt="Dashboard with stats and certificate gallery"></td>
<td width="50%"><b>Import review by the agent</b><br><img src="docs/screenshots/05-import-agent-review.png" alt="Import review showing detected problems"></td>
</tr>
<tr>
<td><b>Live animated certificate</b><br><img src="docs/screenshots/02-certificate-modal.png" alt="Certificate modal playing the live animation"></td>
<td><b>Ask the agent</b><br><img src="docs/screenshots/03-agent-chat.png" alt="Agent chat"></td>
</tr>
<tr>
<td><b>Public verification page</b><br><img src="docs/screenshots/06-verification-page.png" alt="Public verification page"></td>
<td><b>LinkedIn share dialog</b><br><img src="docs/screenshots/07-linkedin-share-dialog.png" alt="LinkedIn share dialog"></td>
</tr>
<tr>
<td><b>Insights and file-size proof</b><br><img src="docs/screenshots/04-insights-size-proof.png" alt="Insights tab"></td>
<td><b>Revoked certificate</b><br><img src="docs/screenshots/10-revoked-page.png" alt="Revoked certificate page"></td>
</tr>
<tr>
<td><b>Dark theme</b><br><img src="docs/screenshots/08-dark-theme.png" alt="Dark theme"></td>
<td><b>Mobile</b><br><img src="docs/screenshots/09-mobile.png" alt="Mobile verification page" width="260"></td>
</tr>
</table>

## Quick start

Requirements: **Node.js 20 or newer**. No database, no system ffmpeg, no browser. Everything needed is installed by npm.

```bash
git clone https://github.com/<your-username>/certificate-agent.git
cd certificate-agent

cp .env.example .env        # Windows: copy .env.example .env
# edit .env: set ADMIN_PASSWORD and CERT_SECRET (see Configuration)

npm install                 # about 10 seconds
npm test                    # 13 self-checks, should all pass
npm start                   # http://localhost:3000
```

Open <http://localhost:3000/admin>, sign in, create an event and click **Try the sample**. The bundled `sample/results.csv` has 39 deliberately messy rows (Hindi names, duplicates, a bad email, an empty name, a prompt-injection string); 37 are usable.

To load a ready-made demo instead: `npm run seed`.

## Configuration

Copy `.env.example` to `.env`. Only the first four matter for a normal run.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `BASE_URL` | `http://localhost:3000` | Public address. It is printed in QR codes and share links, so **set it to your real domain** when deployed |
| `ADMIN_PASSWORD` | (set one) | Password for `/admin` |
| `CERT_SECRET` | (set one) | Secret used to sign certificates. **Changing it invalidates every existing certificate**, so keep it stable and private |
| `ORG_NAME` | `HackIndia` | Organisation name on certificates |
| `OPENAI_API_KEY` | empty | Optional. Enables the AI features; leave empty to use the fallbacks |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used for AI features |
| `SMTP_URL` | empty | e.g. `smtps://user:pass@smtp.example.com`. If empty, emails are saved as `.eml` files in `data/outbox` |
| `MAIL_FROM` | | Sender address |
| `LINKEDIN_ORG_ID` | empty | Optional. Makes "Add to profile" link the certificate to your LinkedIn organisation page |
| `RENDER_WORKERS` | CPU cores - 1 (max 6) | Parallel render workers |
| `VIDEO_WIDTH` | `720` | Video width in pixels |
| `VIDEO_FPS` | `30` | Video frame rate |
| `DATA_DIR` | `./data` | Where the database and rendered media are stored |

Never commit `.env`. It is already in `.gitignore`.

## Using it

1. **Create an event.** Name, tagline, date, location, ID prefix, light or dark theme, optional logo.
2. **Import results.** Drop in a CSV or XLSX. Typical columns are name, email, rank or position, track, team, project. The agent maps them even when headings differ.
3. **Review.** Fix or skip flagged rows, then **Generate**. Stills appear first, then the animations.
4. **Share.** Open a certificate to preview it live, copy its public link, download any format, or email everyone.
5. **Manage.** Revoke or restore a certificate, re-render after a style change, export the ZIP or links CSV, delete an event (you must type its name to confirm).

### Agent commands (Ask the agent tab)

| Say | What happens |
|---|---|
| "how many are rendered?" | Event statistics |
| "show all winners" / "find Rohan" | Searches certificates |
| "make winners dark with a laurel badge" / "make finalists green-forward" | Restyles one tier (or everyone) and re-renders it |
| "regenerate HI26-WIN-..." | Re-renders one certificate |
| "write a LinkedIn caption for HI26-..." | Drafts a caption (add "formal" or "short" to change tone) |
| "revoke HI26-..." | Asks you to confirm first |
| "email everyone" | Asks you to confirm first |

Without an API key the agent understands these common phrases through rules. With a key it handles free-form requests using tool calling.

## How it works

```mermaid
flowchart LR
  A[CSV / XLSX] --> B[Importer + AI mapping<br/>clean, dedupe, validate]
  B --> C[(JSON store)]
  C --> D[Certificate spec<br/>ID + HMAC + seeded style]
  D --> E[Shared SVG renderer<br/>pure function of spec and time]
  E -->|browser| F[Live animation<br/>admin and verify page]
  E -->|server| G[resvg raster frames]
  G --> H[ffmpeg x264 MP4]
  H --> I[Size gate under 3 MB]
  I --> J[WebP / GIF on demand]
  D --> K[Public verify page<br/>QR, OG tags, JSON-LD]
```

The key design choice is **one renderer for everything**. `src/certificate.js` is a pure function of `(spec, t)` that returns an SVG for time `t`. The browser calls it on every animation frame for the live view. The server calls it 240 times (8 s at 30 fps), rasterises each frame with resvg and pipes raw pixels straight into ffmpeg. What you see on screen and what you download are the same picture, and a certificate always loops because `t = 0` and `t = 8` produce the same frame.

Rendering runs in child-process workers through a two-lane queue (stills before video). Unfinished jobs resume after a restart.

## The 3 MB size gate

Rendering happens once; size control never re-renders.

1. The MP4 is encoded with a bitrate cap derived from a 2.6 MB budget.
2. If it is still too big, it is re-encoded down a ladder of quality and resolution until it fits.
3. WebP and GIF are created from the cached MP4 the first time someone downloads them, each with its own quality ladder.
4. The Insights tab reports the largest file of any format. In the demo run it shows 2.62 MB (a GIF), under the 3 MB limit.

## Verification and security

- **ID format:** `HI26-WIN-ACKM-PNP4-Q`: prefix, tier, 8 random Crockford base32 characters and a check character. A typo is caught immediately and reported as "bad format" rather than "not found".
- **Signature:** each record is signed with HMAC-SHA256 using `CERT_SECRET`. If the stored data is altered, the page shows **tampered**.
- **Revocation:** revoked certificates stay on record and the public page says so, with the reason.
- **No personal data** on public pages. Emails are masked in the admin.
- **Input hardening:** the importer strips HTML tags and known prompt-injection phrases; values are length-limited and escaped on output; the AI cannot add facts, because citations containing numbers that are not in the source row are rejected.
- **Admin protection:** signed-cookie session, in-memory rate limiting on login and public endpoints, upload limits.
- **Approval gates:** the agent cannot revoke or mass-email without your Confirm click.
- **Audit log** of admin and agent actions.

## Where AI is used

Optional. Set `OPENAI_API_KEY` to enable. Each feature falls back to rules if there is no key or a call fails.

| Feature | With a key | Without a key |
|---|---|---|
| Column mapping on import | Model proposes the mapping with structured output | Header-name heuristics |
| Achievement citation | Model writes a one-line citation, validated against the row's facts | Template sentence |
| LinkedIn caption | Model drafts a post | Template caption |
| Agent chat | Tool calling with the eight tools below | Rule-based command matching |

Agent tools: `find_certificates`, `event_stats`, `set_style`, `regenerate`, `revoke_certificate` (needs approval), `restore_certificate`, `email_all` (needs approval), `write_caption`.

## API reference

Admin routes require the login cookie.

<details>
<summary><b>Admin API</b></summary>

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/login`, `/api/logout` | Session |
| GET | `/api/me` | Current session |
| GET, POST | `/api/events` | List or create events |
| GET, PATCH, DELETE | `/api/events/:id` | Read, update or delete an event |
| POST, DELETE | `/api/events/:id/logo` | Upload or remove logo |
| POST | `/api/events/:id/import` | Upload a results file for review |
| POST | `/api/events/:id/import-sample` | Load the bundled sample |
| POST | `/api/events/:id/commit` | Generate certificates from the reviewed import |
| GET | `/api/events/:id/progress` | Render progress |
| POST | `/api/events/:id/regenerate-all` | Re-render everything |
| GET | `/api/events/:id/links.csv` | Name, ID and public link per certificate |
| GET | `/api/events/:id/export.zip` | All files, one folder per tier |
| POST | `/api/events/:id/email` | Email all recipients |
| POST | `/api/certs/:cid/revoke` `restore` `regenerate` `email` `theme` | Per-certificate actions |
| GET | `/api/audit` | Audit log |
| POST | `/api/agent`, `/api/agent/confirm` | Chat with the agent, confirm a pending action |
| GET | `/api/sample.csv` | Download the sample file |

</details>

<details>
<summary><b>Public routes</b></summary>

| Method | Route | Purpose |
|---|---|---|
| GET | `/verify/:id` | Verification page (with OG tags and JSON-LD) |
| GET | `/api/verify/:id` | Verification result as JSON |
| GET | `/api/public/:id/spec` | Data used by the live animation |
| POST | `/api/public/:id/track` | Counts views, downloads and shares |
| POST | `/api/public/:id/caption` | LinkedIn caption |
| GET | `/c/:id/credential.json` | Open Badges-style credential |
| GET | `/m/:id/cert.mp4` `.webp` `.gif` `.png` `.pdf` | Media. Add `?dl=1` to download |
| GET | `/m/:id/og.png`, `/m/:id/thumb.png` | Link-preview card and thumbnail |

</details>

Example:

```bash
curl http://localhost:3000/api/verify/HGF26-WIN-ACKM-PNP4-Q
```

## Project structure

```
certificate-agent/
├── src/
│   ├── server.js        Express app and all routes
│   ├── certificate.js   Shared SVG renderer (browser and server)
│   ├── spec.js          Builds a certificate spec: style, palette, badge, pattern
│   ├── ids.js           ID generation, check character, HMAC
│   ├── importer.js      CSV/XLSX parsing, cleaning, dedupe, injection stripping
│   ├── ai.js            OpenAI calls with rule-based fallbacks
│   ├── agent.js         Tool-calling agent and approval gate
│   ├── service.js       Business logic (events, certificates, exports)
│   ├── queue.js         Two-lane render queue with resume
│   ├── worker.js        Child-process render worker
│   ├── raster.js        SVG to pixels (resvg)
│   ├── encode.js        ffmpeg encoding and size gate
│   ├── textfit.js       Name fitting and Devanagari outlines
│   ├── pages.js         Server-rendered verification page
│   ├── mailer.js        SMTP or .eml outbox
│   ├── store.js         JSON file database
│   └── config.js        Environment settings
├── public/              Admin dashboard and verification page (vanilla JS)
├── assets/fonts/        Sora, Playfair Display, Noto Sans Devanagari
├── scripts/             selftest, loop-check, seed, render-one, contact-sheet
├── sample/results.csv   39-row messy demo file
├── docs/screenshots/    Images used in this README
├── Dockerfile
└── .env.example
```

### Scripts

| Command | Does |
|---|---|
| `npm start` | Start the server |
| `npm run dev` | Start with auto-restart on file changes |
| `npm test` | 13 self-checks: IDs, signatures, import cleaning, render, size gate and more |
| `npm run seed` | Create a demo event with the sample data |
| `node scripts/loop-check.js` | Confirm the first and last frames match |
| `node scripts/render-one.js [tier] [light\|dark]` | Render a single sample certificate for quick checks |

## Deployment

Any host that runs Node 20+ works. You need persistent storage for `DATA_DIR`, because the database and rendered media live there.

```bash
docker build -t certificate-agent .
docker run -d -p 3000:3000 \
  -e BASE_URL=https://certs.example.com \
  -e ADMIN_PASSWORD=change-me \
  -e CERT_SECRET=a-long-random-string \
  -v certdata:/app/data \
  certificate-agent
```

Put it behind HTTPS (Caddy, nginx or your platform's proxy). Back up the `data` folder and keep `CERT_SECRET` the same forever.

Rendering is CPU-heavy: expect roughly 15 to 20 seconds of CPU per animation. In the demo run, 37 certificates on 2 cores had stills in about 30 seconds and the first videos in about 80 seconds.

## Honest limitations

- **LinkedIn cannot autoplay HTML animations.** The share link shows a still preview card; the animated MP4 is downloaded and attached to the post. LinkedIn's add-to-profile parameters may also change.
- **The credential JSON is Open Badges-style with an HMAC proof**, not a W3C Data Integrity signature, so third-party badge wallets will not verify it cryptographically.
- **The AI features were tested against a mock OpenAI server**, not a live key. The fallbacks are fully tested. Run it once with your key before relying on them.
- **Scale:** the JSON database and single admin password suit one organiser and thousands of certificates, not a multi-tenant service.
- **Tested in Chromium on Linux** only.

## Credits and license

- Fonts: Sora, Playfair Display and Noto Sans Devanagari, all under the SIL Open Font License (licence files are in `assets/fonts/`).
- Rendering: [resvg](https://github.com/RazrFalcon/resvg), [ffmpeg](https://ffmpeg.org/), [fontkit](https://github.com/foliojs/fontkit), [sharp](https://sharp.pixelplumbing.com/), [pdfkit](https://pdfkit.org/), [qrcode](https://github.com/soldair/node-qrcode), [Express](https://expressjs.com/), [Multer](https://github.com/expressjs/multer), [nodemailer](https://nodemailer.com/), [archiver](https://github.com/archiverjs/node-archiver), [PapaParse](https://www.papaparse.com/), [SheetJS](https://sheetjs.com/), [OpenAI SDK](https://github.com/openai/openai-node).

Released under the [MIT License](LICENSE). Built for HackIndia 2026.
