This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

### Instagram stories: local TypeScript capture

This is separate from the site's Meta API scan. It opens a **visible Chromium browser**
with a dedicated persistent profile. It captures stories currently accessible in the
home tray, including stories not yet viewed; navigation can mark them as viewed.
Expired stories cannot be recovered. No Gemini/AI calls, event extraction, uploads,
database writes, automatic publication, or scheduling are performed.

Use Node.js 22.18+ (or a newer supported release) in an interactive desktop terminal:

```bash
npm install
npx playwright install chromium
npm run instagram:stories -- --login
npm run instagram:stories -- --max 30
```

Complete login, 2FA and cookie dialogs manually in the dedicated browser, then
confirm in the terminal. The `--login` command saves the session and exits without
capturing. Capture runs also ask you to check the session before proceeding.
If Instagram exposes no stable story link, the script asks you to open the first
story manually. Do not use your regular Chrome profile or supply passwords/tokens.

Each run visits at most 30 stories by default (`--max 1` through `--max 50`).
The script pauses the story using its English/Italian accessible control,
waits 2.5 seconds, captures only the central media rectangle, then waits
3.5–7 seconds before advancing. Unrecognized pause controls stop the run; blind
coordinate clicks and held-mouse fallbacks are deliberately avoided. Videos
produce one frame, not a recording.
Stickers/text over that rectangle are included; content outside it is not.
Previously captured story IDs are skipped. Identical decoded pixels share an image
file, even with different PNG encodings; visually similar posters are **not** merged
because small changes can contain different dates or locations.

Private local data lives in `.instagram-stories/`, excluded from Git:

- `profile/`: session cookies and browser data. Treat this like a password.
- `images/<sha256>.png`: screenshots.
- `index.json`: cumulative `{ "version": 1, "captures": [...] }` with `url`,
  `username`, `id`, `capturedAt` (UTC), `imageHash`, and relative `file`.
  This is capture metadata, not extracted event data.

The index is saved atomically after every capture. Errors preserve earlier
captures; malformed indexes or missing indexed images stop the run rather than
silently resetting history. No full-page screenshot fallback is used. Challenge,
login, ambiguous media or stalled navigation stop the run: resolve these manually.
Ctrl+C closes the browser; after a crash/forced termination, a `run.lock` may remain.
It contains the owning PID: verify that process and its dedicated browser are
no longer running before deleting **only that lock file**. Never share a profile
between concurrent processes. Back up or delete local captures/profile deliberately;
there is no automatic retention policy.

Only capture content you are authorized to retain. Browser visibility and delays
do not guarantee protection from Instagram restrictions; this tool does not bypass
access controls, challenges or rate limits. It requires a local desktop, not Vercel.

Validation (synthetic browser fixture only; no Instagram login or network required):

```bash
node --experimental-strip-types --test scripts/instagram-stories.test.mjs
npx eslint scripts/instagram-stories.mts scripts/instagram-stories.test.mjs
npx tsc --noEmit --incremental false
```

### Local TLS certificate errors

If image requests fail with `SELF_SIGNED_CERT_IN_CHAIN` on a network that uses TLS inspection, verify with your network administrator that the inspection certificate is trusted by your operating system. With a Node.js version that supports `NODE_USE_SYSTEM_CA` (tested with Node.js 22.22.3), restart the development server with:

```bash
NODE_USE_SYSTEM_CA=1 npm run dev
```

This includes the operating system's trusted certificates in Node.js certificate verification; it does not disable TLS verification. This setting is optional and applies only to the command above.

## Motion and visual language

The homepage uses an editorial industrial palette. Page content and event cards are visible immediately, without entrance animations delaying the first paint. Interactive controls retain CSS hover and focus states. Motion respects the operating system's `prefers-reduced-motion` setting. The event list requires the project's database and Supabase environment configuration to display live events.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to self-host Inter, including its metric-adjusted fallback through `--font-inter`.

## Public-page loading

- Public event lists use their server-rendered seed on the initial visit instead of immediately requesting the same events again. Missing seeds, seeds from a previous calendar day, explicit `?refresh=1` visits and changes to quick date filters still fetch events. The server cache remains 60 seconds.
- Event-card image sizes follow the grid's columns, gutters and container padding. Only the first two cards load images eagerly; subsequent images remain lazy-loaded.
- React Toastify 11 injects its own styles when the container mounts. Avoid importing its CSS globally as well: that duplicates styles and adds a render-blocking stylesheet to every page.

Validate changes with `node --test lib/public-event-list.test.mjs`, `npx tsc --noEmit` and `npm run build`. After deploying, rerun PageSpeed Insights on the production URL using the same mobile settings; local browser timings are not directly comparable to Lighthouse's throttled results.

## Mobile navigation

Header controls keep at least 16 px of clearance from the viewport edges, including safe areas. The mobile menu opens as a full-screen native dialog, confines keyboard focus, and locks background scrolling. Close it with the close button, Escape, or a navigation link; switching to desktop also closes it.

Quick date filters remain horizontally scrollable without a visible scrollbar. On mobile, the next option is partially clipped at the right edge to indicate more content. Swipe or focus the next button to reach all filters. Run the focused browser checks with `npx cypress run --spec cypress/e2e/header-mobile.cy.ts` against the local app.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
