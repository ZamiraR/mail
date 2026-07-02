# PISA 2029 MAIL — Kazakh Mock Assessment (Claude-scored)

Three PISA-style "Media and AI Literacy" items, in Kazakh, each targeting a different MAIL competence.
Items 1-2 are **interactive chat flows**: messages arrive sequentially with typing indicators, the student
picks a reply (their choice is sent as a chat bubble), and when a character asks "Неге?" the student types
their justification directly into the chat — that typed message is the assessed constructed response.

1. **item1.html** — "Адал таңдау: ЖИ, рұқсаттар және бөлісу" — Reflect and Act Ethically and Responsibly
   (interactive chat: chatbot-written essay dilemma with Нұрлан; sharing an embarrassing video with Арман;
   the FotoFun app "enters the chat" and requests unnecessary permissions — Learning/Relationships)
2. **item2.html** — "Топтық жоба: бір чат, бір команда" — Participate and Collaborate
   (interactive group chat: mockery de-escalation, constructive feedback requested by Әсел herself,
   the AI assistant's "I'll do everything" offer, fair task division — Relationships)
3. **item3.html** — "Постыңды өзің жаса" — Create
   (media-studio composer: AI image prompting, caption choice with a clickbait distractor, AI disclosure,
   audience awareness — Citizenship)

Item development followed the framework's task descriptors (context/purpose, media, tools, task format,
difficulty drivers) — see `ITEM_DEVELOPMENT_REPORT.md`. To generate more items with Claude, use
`GLOBAL_PROMPT_SONNET5.md`.

Unlike the earlier local-heuristic version, **student open-ended responses are scored by the Claude API**
(Anthropic, model `claude-sonnet-5`) against the framework's rubric text, via a Netlify serverless
function (`netlify/functions/assess.js`). The API key is never included in this repo or sent to the
browser — it lives only as a Netlify environment variable.

## Why this can't be deployed by dragging a zip onto Netlify

Netlify's drag-and-drop deploy only publishes static files — it does not run serverless functions.
Because scoring needs a secret API key, that call has to happen server-side. This requires either the
Netlify CLI or a Git-connected site. Below are the Git steps.

## Deploy steps

1. **Create a GitHub repository** (private is fine). This folder already has a git repo initialised
   with one commit (`git log` will show it), so you just need to point it at GitHub and push:
   ```bash
   cd mail-mock-test-kk-v3
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
   (If you'd rather start your own history, delete the `.git` folder first and run `git init` yourself.)

2. **Connect the repo in Netlify:**
   - Netlify dashboard → *Add new site* → *Import an existing project* → choose GitHub → select this repo.
   - Build settings: leave the build command empty, publish directory `.` (these are already set in
     `netlify.toml`, so Netlify should detect them automatically).
   - Click **Deploy site**.

3. **Add your Anthropic API key as an environment variable (do this before or right after the first deploy):**
   - Netlify dashboard → your site → **Site configuration → Environment variables → Add a variable**.
   - Key: `ANTHROPIC_API_KEY`
   - Value: your key from [console.anthropic.com](https://console.anthropic.com) (starts with `sk-ant-...`).
   - Scope: all deploy contexts.
   - Trigger a redeploy (Deploys → Trigger deploy → Deploy site) so the function picks up the new variable.

4. **Make sure your Anthropic account has credit/billing enabled** at console.anthropic.com — the function
   will return a clear error in the feedback panel if the key is missing or the account has no credit,
   rather than failing silently.

## Deploying to Cloudflare Pages instead of Netlify

The project works on either platform unchanged — both `netlify/functions/assess.js` (Netlify) and
`functions/api/assess.js` (Cloudflare Pages) exist side by side with the same scoring logic, and the
front-end always calls `/api/assess` (Netlify has a redirect in `netlify.toml` that routes this to its
function; Cloudflare picks up `functions/api/assess.js` automatically because of its file path). Only
deploy to one platform at a time — whichever you pick, ignore the other platform's setup steps.

### Option A — Git integration (closest to the Netlify flow above)

1. Push this repo to GitHub (see the git steps above — already done for you, just add a remote and push).
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → select the repo.
3. Build settings: Framework preset **None**, build command **empty**, build output directory **`/`**.
4. Deploy. Cloudflare will detect `functions/api/assess.js` automatically.
5. **Settings → Environment variables → Add variable**: name `ANTHROPIC_API_KEY`, value your key from
   console.anthropic.com, type **Secret**, add it to both Production and Preview. Redeploy for it to
   take effect (Deployments → retry latest, or push an empty commit).

### Option B — Direct deploy with Wrangler CLI (no GitHub needed at all)

```bash
npm install -g wrangler
wrangler login                                   # opens a browser to authenticate
cd mail-mock-test-kk-v3
wrangler pages deploy . --project-name=mail-mock-kk
wrangler pages secret put ANTHROPIC_API_KEY --project-name=mail-mock-kk
# (paste your key when prompted)
```

Wrangler bundles the `functions/` folder along with the static files in one step — this is the fastest
path if you don't want to touch Git or GitHub at all. Re-run `wrangler pages deploy .` any time you edit
the site to push a new version.

## Deploying to GitHub Pages (site) + a standalone Cloudflare Worker (scoring)

GitHub Pages only serves static files — it cannot run the scoring function or keep your API key
secret. So this path splits the project in two: GitHub Pages hosts the pages, and a small, separate
Cloudflare Worker (in the `worker/` folder) handles just the one `/assess` API call. This is more moving
parts than the Cloudflare Pages / Netlify options above — only use it if you specifically want the site
itself to live on a `github.io` address.

### 1. Turn on GitHub Pages for your repo

- On your repo's GitHub page → **Settings → Pages**.
- Under "Build and deployment", Source: **Deploy from a branch**.
- Branch: **main**, folder **/ (root)** → **Save**.
- After a minute, GitHub shows your site's URL, like `https://your-username.github.io/mail-mock-kk/`.
  (The scoring button won't work yet — that's expected until step 3.)

### 2. Deploy the standalone Worker

```bash
cd mail-mock-test-kk-v3/worker
npm install -g wrangler      # skip if you already have it
wrangler login
wrangler deploy
wrangler secret put ANTHROPIC_API_KEY
# (paste your key when prompted)
```

`wrangler deploy` prints a URL at the end, like `https://mail-mock-assess.YOUR-SUBDOMAIN.workers.dev`.
Copy it.

### 3. Point the site at your Worker

- Open `script.js` in the project, find this line near the top of `assessWithClaude`:
  ```js
  const ASSESS_ENDPOINT = '/api/assess';
  ```
- Change it to your Worker's URL from step 2:
  ```js
  const ASSESS_ENDPOINT = 'https://mail-mock-assess.YOUR-SUBDOMAIN.workers.dev';
  ```
- Save the file, then upload the updated `script.js` to your GitHub repo (via GitHub Desktop, git push,
  or the "Add file → Upload files" web page — whichever you used originally) and commit the change.
  GitHub Pages redeploys automatically within a minute or two.

### 4. (Optional but recommended) Lock the Worker down

By default `worker/assess-worker.js` has `ALLOWED_ORIGIN = "*"`, meaning any website could call your
scoring endpoint and spend your Claude credits. Once you know your GitHub Pages URL, open
`worker/assess-worker.js` and change that line to your exact URL, e.g.:
```js
const ALLOWED_ORIGIN = "https://your-username.github.io";
```
then redeploy the Worker with `wrangler deploy` again from inside the `worker/` folder.

### 5. Test it

Open your `github.io` URL, click through an item, submit an answer, confirm you get real Claude feedback.

## Cost notes

- Each item submission = one Claude API call (`claude-sonnet-5`, max 700 output tokens, prompt ~400-600
  tokens). Check current per-token pricing at anthropic.com/pricing before rolling this out to a class —
  Sonnet is noticeably more expensive per call than Haiku. If cost becomes a concern, change `MODEL` in
  `netlify/functions/assess.js` (currently `"claude-sonnet-5"`) to `"claude-haiku-4-5-20251001"` and
  redeploy — no other code changes needed.
- There is no rate limiting or per-user quota built in. For a real classroom rollout, consider adding a
  simple submission cap (e.g. via Netlify Identity or a shared secret) so the endpoint can't be spammed by
  outside visitors, since the function URL is publicly reachable once deployed.

## Try it right now, with zero setup

Unzip the folder and open `index.html` directly in a browser (or serve the folder with any static
server, e.g. `python3 -m http.server` from inside it, then visit `http://localhost:8000`). You can click
through every screen — chat/browser windows, the deepfake hotspots, all the form fields — exactly as in
the live version.

Since no serverless function is running yet, hitting "submit" will automatically fall back to a **local
demo score** (grey header, clearly labelled "ЖЕРГІЛІКТІ ДЕМО — Claude API емес"). It's a crude
word-count placeholder, not real evaluation — just enough to see the feedback panel and rubric layout
work. Once you deploy with `ANTHROPIC_API_KEY` set, the exact same button calls the real Claude API and
the header switches to the normal "Claude API бағалады" label automatically — no code changes needed.

## Local testing without deploying

You can sanity-check the function logic locally with a stub (no real API key needed):

```bash
node -e '
process.env.ANTHROPIC_API_KEY = "test";
global.fetch = async () => ({ ok: true, json: async () => ({ content: [{ text: "{\"level\":\"High\",\"reasons\":[\"ok\"]}" }] }) });
require("./netlify/functions/assess.js").handler({
  httpMethod: "POST",
  body: JSON.stringify({ rubric: [{level:"Low",text:"x"}], responses: { a: "b" } })
}).then(r => console.log(r));
'
```

To actually test the live Claude call before deploying, install the Netlify CLI and run `netlify dev`
(requires `netlify login` first) with `ANTHROPIC_API_KEY` set in a local `.env` file.

## Files

- `index.html`, `item1.html`, `item2.html`, `item3.html`, `results.html` — the site pages
- `style.css`, `script.js` — shared styles and helpers (`assessWithClaude()` in `script.js` calls the function)
- `netlify/functions/assess.js` — the scoring function (Netlify)
- `functions/api/assess.js` — the same scoring function, written for Cloudflare Pages Functions
- `netlify.toml` — tells Netlify where the functions live, publishes the repo root, and redirects
  `/api/assess` to the Netlify function so both platforms answer the same URL
- `worker/assess-worker.js` + `worker/wrangler.toml` — a standalone Cloudflare Worker version of the same
  scoring function, with CORS enabled, for when the site itself is hosted elsewhere (e.g. GitHub Pages)
  and can't run functions of its own — see "Deploying to GitHub Pages" above
- `package.json` — minimal metadata (no dependencies; uses Node's built-in `fetch`)

## Disclaimer

Unofficial, illustrative mock-up based on the OECD's first-draft PISA 2029 MAIL Assessment Framework.
Not an official PISA product. All names, scenarios and characters (Aigerim, Ainur apai, Sanzhar Tileuov,
Gulnar teacher, Dana, Erbol, etc.) are fictional.
