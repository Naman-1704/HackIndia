# Certificate Agent

**An AI agent that turns hackathon results into animated, verifiable, shareable certificates.**
Built for HackIndia PS-01 (Workflow Automation): upload a results sheet, get one cinematic certificate per participant, each with a unique ID, a QR code and a public verification page, ready for LinkedIn.

---

## 1. What you get

| PS requirement | How this project does it |
|---|---|
| Personalised certificate | Name, tier, rank, track, team, project, a one-line citation and a unique design for every person |
| Left-to-right light sweep | A holographic orange-to-green band sweeps across the card (winners get a second sweep) |
| Glowing border | The border draws itself, glows, and a bright comet travels around it |
| Flowing gradients | Background gradient and colour blobs drift continuously and loop |
| Sequential reveal | Border, header, badge pop, name reveal, tier, citation, rank count-up, footer, sweep |
| Name, tier, event, unique ID | All on every certificate |
| QR + public verification page | QR on the certificate opens `/verify/<ID>` (no login) |
| Bulk generation | CSV or Excel, up to 5,000 rows, background render queue with live progress |
| One-click download | MP4, animated WebP, GIF, PNG, PDF, credential JSON, plus a ZIP of everything |
| LinkedIn sharing | Share dialog with AI caption, "Add to profile" link, video download, and phone share sheet |
| File size under 3 MB | MP4 is re-encoded automatically until it fits. Measured on 37 certificates: MP4 1.06 to 1.44 MB, largest file of any format 1.79 MB |
| HackIndia orange and green, not only dark | Light premium theme by default, dark theme available per certificate or per tier |
| Smooth looping | The video loops seamlessly (the last frame matches the first to within a few colour levels, checked by `scripts/loop-check.js`) |
| Unique visual identity | Background pattern, colours, badge and fingerprint are derived from each certificate's ID |

### What makes it different

1. **One renderer for everything.** `src/certificate.js` draws the certificate as a function of time. The browser calls it every frame for the live view and the server calls it for every video frame, so what people see online is exactly what is in the MP4, PNG and PDF.
2. **A real agent, not a template.** It maps messy columns, fixes casing, flags duplicates and bad emails, strips markup and prompt-injection text, assigns tiers, writes citations, and takes plain-English commands. Dangerous actions (revoke, email everyone) always wait for your confirmation.
3. **Works with or without OpenAI.** Every AI feature has a rule-based fallback, so the demo never breaks if the key or the credits run out.
4. **AI guardrails.** Citations may only use the facts in the spreadsheet row, and any sentence containing a number that is not in those facts is rejected. Spreadsheet cells are treated as data, never as instructions.
5. **Verification you can trust.** The ID ends in a check character that catches typos, every record is HMAC-signed, status is checked live on every visit, and revoking flips the public page to "Revoked" immediately.
6. **LinkedIn done honestly.** LinkedIn cannot play animations from a link, so the share dialog gives you the three things that actually work together: a caption, the small MP4 to attach, and a pre-filled Licenses and certifications link.
7. **Hindi and other scripts.** Devanagari names and text are drawn as shaped vector outlines, so conjuncts render correctly.
8. **Previews are instant, videos render in the background.** Gallery thumbnails, link-preview cards and verification pages appear within seconds; the animated files fill in behind.

---

## 2. Set it up on your PC (step by step)

You need **Node.js 20 or newer** and about 600 MB of disk space. Nothing else: FFmpeg, fonts and the image libraries come with `npm install`.

### Step 1: Install Node.js
1. Go to https://nodejs.org and download the **LTS** version for your system. Run the installer with the default options.
2. Open a terminal (Windows: search for **PowerShell**; Mac: **Terminal**).
3. Check it worked:
   ```
   node -v
   ```
   You should see `v20` or higher.

### Step 2: Get the project
Unzip `certificate-agent.zip` somewhere easy, for example `C:\hackathon\certificate-agent` or `~/certificate-agent`. In the terminal, go into that folder:
```
cd C:\hackathon\certificate-agent
```

### Step 3: Create your settings file
Copy the template to a real settings file.

- Windows (PowerShell): `copy .env.example .env`
- Mac or Linux: `cp .env.example .env`

Open `.env` in any text editor and set at least these:
```
ADMIN_PASSWORD=choose-a-password
CERT_SECRET=type-a-long-random-sentence-here
```
`CERT_SECRET` signs every certificate. Choose it once and never change it after you have issued certificates, or older certificates will show a failed integrity check.

### Step 4: Install
```
npm install
```
This takes one to three minutes the first time.

### Step 5: Check everything works
```
npm test
```
You should see `13 checks passed`. This tests ID checking, signatures, the spreadsheet cleaner, the AI guardrails and the agent, using a built-in fake OpenAI, so it needs no internet and no key.

### Step 6: Start it
```
npm start
```
Leave this window open. You will see the addresses:
- **Admin dashboard:** http://localhost:3000/admin (sign in with your `ADMIN_PASSWORD`)
- **Public verification page:** http://localhost:3000/verify

### Step 7: Make your first certificates
1. Click **+ New event** and fill in the name, date and location.
2. Optional: **Upload logo** (the official HackIndia logo).
3. On **Import results**, click **Try the sample (39 messy rows)**, or drop in your own CSV or Excel file.
4. Review the agent's work: matched columns, the fixes it made, the tier rules, and the editable table. Change anything you like.
5. Click **Generate N certificates**.
6. In **Certificates**, previews appear in seconds and animations fill in behind with a progress bar. Click any card to watch the live animation.
7. Open **Open page** on a card to see what the participant sees. Click **Share on LinkedIn** there to try the sharing flow.

### Step 8 (optional): Test the QR code from your phone
A QR code contains the address it was generated with, so set the address **before** generating certificates.
1. Connect your phone to the same Wi-Fi as your PC.
2. Find your PC's local address (Windows: `ipconfig`, look for IPv4, for example `192.168.1.20`; Mac: `ipconfig getifaddr en0`).
3. In `.env` set `BASE_URL=http://192.168.1.20:3000`, then stop the server (Ctrl+C) and run `npm start` again.
4. Allow Node through the firewall if Windows asks.
5. Generate your certificates and scan the QR code on screen with your phone.

If you change `BASE_URL` after generating, click **Re-render all** so the QR codes are rebuilt.

To demo from anywhere, a tunnel such as `cloudflared` or `ngrok` gives you a public https address. Put it in `BASE_URL` before generating.

### Step 9 (optional): Turn on OpenAI
In `.env`:
```
OPENAI_API_KEY=sk-...your key...
OPENAI_MODEL=gpt-4o-mini
```
Restart. The sidebar now says "AI on". The AI is used for: matching unusual column names, writing the one-line citation for each person, writing LinkedIn captions, and understanding free-form agent chat. The **Insights** tab shows calls and tokens used. Each citation request covers 12 people, so the cost for a large event is small; check OpenAI's price page for your model.

### Step 10 (optional): Send real emails
Leave `SMTP_URL` empty to save emails as files in `data/outbox` (good for demos). To really send, set for example for Gmail with an app password:
```
SMTP_URL=smtps://yourname%40gmail.com:your-app-password@smtp.gmail.com:465
MAIL_FROM=HackIndia <yourname@gmail.com>
```
(`@` in the username is written `%40`.)

### Speed settings
Each animation takes roughly 15 to 20 seconds of one CPU core to render. Set `RENDER_WORKERS` in `.env` to the number of CPU cores minus one (for example `3` on a 4-core laptop). Stills, previews and verification pages do not wait for videos.

### Load the demo data without clicking
Stop the server (Ctrl+C), then run `npm run seed`. It creates the "HackIndia 2026 Grand Finale" event from the sample file and waits until every animation is rendered. Then run `npm start`.

---

## 3. Using it

**Agent chat (Ask the agent tab)** understands requests such as:
- `make finalists green-forward`
- `make winners dark with a laurel badge`
- `make participants light with hex pattern`
- `show all finalists`, `find Priya`
- `how many are rendered?`
- `write a formal caption for HI26-WIN-XXXX-XXXX-X`
- `revoke HI26-FIN-XXXX-XXXX-X because plagiarism` (asks you to confirm)
- `send emails to everyone` (asks you to confirm)

**Deleting things:** open the event and click **Delete event** (top right). It asks for confirmation and, if the event has certificates, for you to type its name. This removes the certificates, their files and their verification pages for good, so old QR codes will say "not found". To withdraw a single certificate without deleting it, open it and click **Revoke** (it can be restored).

**Exports:** the **Download ZIP** button gives one folder per tier with MP4, PNG and PDF for each person plus `links.csv`. **Links CSV** gives name, email, ID and verify URL for a mail merge.

**Tier rules:** by default rank 1 is Winner, 2 First runner-up, 3 Second runner-up, up to 10 Finalist, everyone else Participant. Change them on the import screen. A `tier` or `special award` column in your file overrides the rules.

**Styles:** palettes `saffron_wave`, `emerald_dawn`, `gold_ember`, `tricolor_mist`; patterns `guilloche`, `rays`, `wave_lines`, `constellation`, `hex_grid`; badges `rosette`, `star`, `hex`, `shield`, `laurel`; themes `light`, `dark`.

---

## 4. How it works

```
results.csv / .xlsx
      |
      v
 importer.js ──> ai.js (column mapping, citations)      rules fallback if no key
      |           cleaning, duplicate and injection checks
      v
 service.js ──> ids.js (ID with check character, HMAC signature)
      |           store.js (data/db.json)
      v
 queue.js ──> worker.js ──> certificate.js (frame at time t, SVG)
                  |            raster.js (resvg, fonts bundled)
                  v            encode.js (ffmpeg, size gate)
         data/media/<ID>/cert.mp4 .png .pdf .webp .gif og.png
      |
      v
 server.js ──> /admin (dashboard)   /verify/<ID> (public page)   /m/<ID>/<file> (downloads)
```

| File | Job |
|---|---|
| `src/certificate.js` | The design and the whole animation timeline. Runs in the browser and on the server |
| `src/encode.js` | Frames to MP4, then WebP and GIF on demand, automatic size gate under 3 MB, PDF, OG card |
| `src/ids.js` | Verification IDs, check character, HMAC signatures |
| `src/importer.js` | CSV and Excel reading, cleaning, tier assignment, issue list |
| `src/ai.js` | All OpenAI calls, with guardrails and fallbacks |
| `src/agent.js` | The organiser agent and its tools, approval gates |
| `src/service.js` | Business logic shared by the dashboard and the agent |
| `src/pages.js` | Public verification page with Open Graph and structured data |
| `public/admin.*` | The organiser dashboard |
| `scripts/` | `selftest.js`, `loop-check.js`, `seed.js`, preview helpers |

**The 3 MB guarantee.** The video is encoded with a bitrate cap sized for under 2.6 MB. If a file still comes out larger than about 2.9 MB, it is re-encoded with a ladder of lower quality and resolution until it fits. WebP and GIF have their own ladders. The **Insights** tab shows the largest file and the average MP4 size.

---

## 5. Rehearse the demo (5 minutes)

1. **Problem (30 s):** show a plain PDF certificate. "Nobody shares this, and anyone can edit it."
2. **Upload (45 s):** drop the messy sample. Point at the fixed casing, the skipped duplicate, the stripped script text, the invalid email.
3. **Agent (45 s):** type `make finalists green-forward`, then `make winners dark with a laurel badge`.
4. **Generate (45 s):** click Generate. Previews appear at once. Open the Insights tab: every file under 3 MB.
5. **Participant (60 s):** open a verification page on your phone, watch the reveal, tap **Share on LinkedIn**, show the caption and the add-to-profile link.
6. **Trust (45 s):** scan the QR from another screen. Then revoke that certificate and refresh: red "Revoked" banner. Enter a wrong ID to show the typo detection.
7. **Close (15 s):** "Minutes instead of days. Unique, verifiable and made to be shared."

Keep a screen recording as a backup in case the venue Wi-Fi fails.

---

## 6. Honest limits (say these before a judge asks)

- **AI features were tested against a mock OpenAI server, not a live key**, because no key was available while building. Run it once with your key before the demo. If the model's answer is ever unusable, the app falls back to its rule-based version.
- **LinkedIn cannot autoplay an animation from a link.** The app gives you the best available combination (caption, small MP4, add-to-profile link). LinkedIn's add-to-profile parameters can change, so test it once with a real account.
- **The credential JSON is Open Badges 3.0 style with an HMAC integrity value**, not a W3C Data Integrity signature. It is honest about this inside the file.
- **Data is stored in one JSON file** (`data/db.json`). That is fine for thousands of certificates and one organiser. For a multi-organiser service, swap in Postgres.
- **One admin password**, no user accounts.
- **Render speed** is roughly 15 to 20 seconds of CPU per animation. A 500-person event needs about 35 minutes with 4 workers. Previews and verification pages are available immediately.
- Tested in Chromium. Check your own phone browser once.

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` fails on `sharp` or `ffmpeg-static` | Check you have internet access and Node 20 or newer; run `npm install` again |
| Port already in use | Change `PORT` in `.env` and `BASE_URL` to match |
| QR code opens `localhost` on the phone | Set `BASE_URL` to your PC's Wi-Fi address (Step 8), restart, then **Re-render all** |
| "Sign in required" after a restart | Sign in again; sessions last 12 hours |
| Certificates show "failed integrity check" | `CERT_SECRET` in `.env` was changed after issuing. Restore the old value |
| Animations stay at "rendering" | Look at the terminal for errors; run `npm test`; check disk space |
| Want a clean slate | Stop the server and delete the `data` folder |

## 8. Deploying for real

The included `Dockerfile` runs the app anywhere that runs containers. Mount a volume at `/app/data`, set `BASE_URL` to the public https address, and set `ADMIN_PASSWORD`, `CERT_SECRET` and optionally `OPENAI_API_KEY` as environment variables. Put it behind https.

Fonts: Sora, Playfair Display and Noto Sans Devanagari, all under the SIL Open Font License (licence files are in `assets/fonts`). Replace the certificate colours in `src/certificate.js` (`BRAND`) if HackIndia provides an official palette.
