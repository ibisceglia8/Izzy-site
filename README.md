# Izzy Bisceglia · Performance & Wellness

Static site (GitHub Pages). GitHub Actions keep it fresh:

- `update-schedule.yml` pulls Izzy's classes from the public Best Fitness Albany schedule into `izzy-schedule.json`.
- `update-gallery.yml` keeps `gallery/` and `gallery.json` in step with the shared iCloud album: new photos are added, photos deleted from the album are removed. It needs a repo secret `ICLOUD_ALBUM_TOKEN` (the text after `#` in the shared album link).

To hide a photo, move its `guid` from `photos` into the `exclude` list in `gallery.json` and delete its file.
- `update-substack.yml` runs every hour and copies new letters from the Izzy in Motion Substack (izzyinmotion.substack.com/feed; Substack blocks GitHub, so it reads the feed through the free rss2json.com service) into `posts.json`. Both sites show them on the Newsletter page and as the latest letter on Home, at `#post/<slug>`. Run it by hand from the Actions tab to import right away.

## The lite site

`lite/index.html` is the main site without the run club, the yoga retreat and the shop. It is built from `index.html`, so after changing the main page run:

    python3 scripts/build-lite.py

and commit both files. The script stops with a message if a change to the main page means one of its cuts no longer matches.


## Keeping the Claude artifacts in step

The site has two Claude artifacts: "Future" mirrors the main site and "Bisceglia Performance & Wellness" mirrors the lite site. An hourly Claude task copies edits made in either artifact into this repo (and republishes an artifact when the site here changed). It compares them with:

    python3 scripts/artifact-diff.py main|lite <artifact index.html>

which ignores the artifact-only head lines and prints what differs.
