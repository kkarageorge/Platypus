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

The menu and tabs show Board only. The backlog opens from the bucket list on the board (last choices: Backlog, New bucket), or from a `#backlog` link.

Deep links: `#board?card=G12`, `#board?p=P&b=<bucket>`, `#backlog?p=L&st=all`, `#notes?page=<id>`, `#needs`.

## Osprey link
`/osprey/` hands a tapped link over to the Osprey app on KK's phone (`osprey://home`); `/osprey/#<name>` opens it at that place. The page is public, so it never names a report or holds data. The app's own code is in a private repo.

## Kookaburra
The daily briefing app lives in its own repo, kkarageorge/Kookaburra (https://kkarageorge.github.io/Kookaburra/), so it installs as its own app. `/kookaburra/` here only redirects there. It shares this repo's sign-in and table (`kb-*` collections) and keeps copies of `platypus.js` and `vendor/`.
