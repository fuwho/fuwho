# Changing the site and the profile

Everything you'd want to change is in **`profile.config.json`**. Edit it on GitHub (the pencil icon), commit, and within a couple of minutes the site at <https://fuwho.github.io/fuwho/> and every image on your profile (header, project cards, skills, activity) redraw themselves.

## Adding a project

Make the repository public. That's it: the next daily run (or the next change to the config) adds it as a new star on the site, a new card on your profile and a new label in the header, using the repository's description and website field.

To write about it properly, add an entry under `projects`, keyed by the repository name exactly as it appears on GitHub:

```json
"my-new-tool": {
  "title": "My New Tool",
  "short": "New Tool",
  "arabic": "",
  "order": 2,
  "tagline": "One sentence on what it does and for whom.",
  "notes": [
    "The interesting decision you made.",
    "What you'd tell an interviewer about it."
  ],
  "live": "https://example.com",
  "liveLabel": "Live demo"
}
```

- `order`: lower numbers come first. The first project becomes the brightest star in the middle of the chart.
- `short`: optional, a shorter label for the chart.
- `notes`: shown when someone opens the star.

Only public repositories appear. An entry in `projects` for a repository that isn't public yet is simply skipped until it is.

## Hiding a repository

Add its name to `hide`.

## The red star

`target` is whatever you're working towards. Right now it's the eJPT. When you pass it, change it to the next goal.

## Skills and links

`skills` is a list of groups, each with a list of items. `links` takes `github`, `linkedin` and `email`; leave one out to hide it. The email in the README's last line is written by hand, so change it there too.

## Running the refresh by hand

Actions → **site data** → **Run workflow**.

## Files

| File | What it is |
|---|---|
| `profile.config.json` | Everything you edit |
| `docs/` | The website (served by GitHub Pages) |
| `scripts/build-site-data.mjs` | Reads your repositories and writes `docs/data/profile.json` and the README cards |
| `scripts/readme_art.py` | Draws the header, cards, skills and activity images from that data |
| `.github/workflows/site-data.yml` | Runs both scripts every day |
| `.github/workflows/flag-check.yml` | Checks flags for the lost star |
| `assets/` | The generated profile images. Don't edit them by hand; they are redrawn every night |
