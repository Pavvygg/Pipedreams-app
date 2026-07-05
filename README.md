# Pipe & Room Layout Tool — Web App

A fully client-side web app — no backend, no server, no database. Everything
runs in the browser. This makes hosting trivial and free.

## Run it locally (development)

```bash
npm install
npm run dev
```

Opens at http://localhost:5173 with hot-reload as you edit `src/App.jsx`.

## Build for production

```bash
npm run build
```

This produces a `dist/` folder containing plain HTML/CSS/JS — a fully
static site. That's the entire deliverable; there's nothing else to deploy.

## Hosting options (all free, all static, no backend needed)

Pick any one:

- **Netlify** — drag the `dist/` folder onto app.netlify.com/drop, or connect
  the repo and set build command `npm run build`, publish directory `dist`.
- **Vercel** — `vercel deploy` from this folder, or connect the repo with the
  same build command/output directory as above.
- **GitHub Pages** — push `dist/` contents to a `gh-pages` branch (or use the
  `gh-pages` npm package to automate it).
- **Cloudflare Pages** — same build command/output directory as Netlify.

You can also just open `dist/index.html` directly if your browser allows
local ES modules, but a static host (or `npm run preview`) is more reliable.

## What's in here

- `src/App.jsx` — the entire app (setup wizard + drawing canvas)
- Uses `lucide-react` for icons and Tailwind for styling — both bundled at
  build time, so the shipped site has zero runtime dependencies on external
  services.
- No data leaves the browser. If you later want projects to persist between
  sessions or sync across devices, that would need browser storage
  (localStorage/IndexedDB) or a backend — neither is included yet.
