# Izzy Bisceglia · Performance & Wellness

Static site (GitHub Pages). GitHub Actions keep it fresh:

- `update-schedule.yml` pulls Izzy's classes from the public Best Fitness Albany schedule into `izzy-schedule.json`.
- `update-gallery.yml` keeps `gallery/` and `gallery.json` in step with the shared iCloud album: new photos are added, photos deleted from the album are removed. It needs a repo secret `ICLOUD_ALBUM_TOKEN` (the text after `#` in the shared album link).

To hide a photo, move its `guid` from `photos` into the `exclude` list in `gallery.json` and delete its file.
- `update-substack.yml` runs every hour and copies new letters from the Izzy in Motion Substack (izzyinmotion.substack.com/feed; Substack blocks GitHub, so it reads the feed through the free rss2json.com service) into `posts.json`. Both sites show them on the Newsletter page and as the latest letter on Home, at `#post/<slug>`. Run it by hand from the Actions tab to import right away.

## The public site and the full site

izzybisceglia.com shows the lite site for now: `index.html`, which is the full site without the run club, the yoga retreat and the shop. The full site is `full.html`. It is not linked from anywhere and is marked noindex, so it stays out of view until Izzy is ready to launch it. `lite/` only forwards old links to the home page.

`index.html` is built from `full.html`, so after changing the full site run:

    python3 scripts/build-lite.py

and commit both files. The script stops with a message if a change to the full site means one of its cuts no longer matches.

To launch the full site later: rename `full.html` to `index.html` (replacing the lite one) and stop running the build script.


## Keeping the Claude artifacts in step

The site has two Claude artifacts: "Future" mirrors the full site (`full.html`) and "Bisceglia Performance & Wellness" mirrors the public lite site (`index.html`). An hourly Claude task copies edits made in either artifact into this repo (and republishes an artifact when the site here changed). It compares them with:

    python3 scripts/artifact-diff.py main|lite <artifact index.html>

which ignores the artifact-only head lines and prints what differs.

## Emailing each letter (Brevo)

`scripts/send-newsletter.mjs` runs right after the Substack import and emails every new letter, in full, to a Brevo contact list. It does nothing until the repo secret `BREVO_API_KEY` exists. Optional repo variables: `BREVO_LIST_ID` (default 2, Brevo's first list) and `NEWSLETTER_FROM` (sender address, verified in Brevo; default izzy@izzybisceglia.com, which forwards to Izzy's Gmail through Porkbun). `newsletter-sent.json` records which letters were already emailed; the first run with a key only records the existing letters, so old ones are never sent.
