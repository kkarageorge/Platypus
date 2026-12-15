# Platypus

KK's task board and notes, as an installable web app.

- Site: https://kkarageorge.github.io/Platypus/
- Data: Supabase table `public.platypus_docs` (one row per document). Only the owner's account can read or write it (row-level security).
- `platypus.js` provides the small runtime the page expects (database, dictation, downloads, install) on top of Supabase and the browser.
- Install: open the site in Edge or Chrome and choose Install app.
