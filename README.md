# Platypus

KK's task board and notes, as an installable web app.

- Site: https://kkarageorge.github.io/Platypus/
- Data: Supabase table `public.platypus_docs` (one row per document). Only the owner's account can read or write it (row-level security).
- `platypus.js` provides the small runtime the page expects (database, dictation, downloads, install) on top of Supabase and the browser.
- Install: open the site in Edge or Chrome and choose Install app.

## Card fields that keep the board easy to follow
- `now` {next, waitingOn kk|claude|other|"", who}: the card's Now box. The Needs you tab (`#needs`) lists every unparked open card where waitingOn is kk.
- `log` [{at, text, by}]: dated history, shown folded. Dated updates go here, not in the note.
- `group`: cards to decide together, shown as one group in Needs you.
- Active-bucket cards untouched for 10 days show a quiet "N days quiet" tag.
- Older cards without these fields still display as before.

Deep links: `#board?card=G12`, `#board?p=P&b=<bucket>`, `#backlog?p=L&st=all`, `#notes?page=<id>`, `#needs`.

## Kookaburra (daily briefing) at /kookaburra/
- Site: https://kkarageorge.github.io/Platypus/kookaburra/ — installs as its own app with the gold kookaburra icon.
- Same sign-in and table as Platypus. Collections: `kb-briefing` (doc `today` = the briefing JSON the 5:45 routine builds), `kb-priorities` (`today`), `kb-stats` (`adrev`, `tcg`, `numbat`), `kb-done` (ticks), `kb-inbox` (Tell Claude notes, status new → seen → done with `reply`).
- `kookaburra/index.html` is built from the Kookaburra source in the governance project files (head.html + tail.html); the same code runs in the Claude artifact, where it reads the embedded DATA block and the artifact's own db instead.
- Bump `CACHE` in `kookaburra/sw.js` on each change to the app.
