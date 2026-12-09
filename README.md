# Streak 2027

One commit + one LeetCode problem, every day of 2027. This site tracks both automatically.

## How it works

```
every 2h   GitHub Action → fetch GitHub + LeetCode → commit data.json ─┐
you push   code changes ───────────────────────────────────────────────┤
                                                                       ▼
                                                    Vercel redeploys on every push to main
```

- **GitHub**: reads your contribution calendar (the same green squares as your profile).
- **LeetCode**: records accepted submissions from your public profile.

## Setup

1. Set your usernames and timezone in `config.json`.
2. Push to `main` on GitHub.
3. Add a repo secret **`GH_PAT`** (Settings → Secrets and variables → Actions) containing a classic
   token with only the `read:user` scope, so private-repo contributions count.
4. On vercel.com: **Add New → Project → import the repo**. Set Framework Preset to **Other**,
   leave the build command empty and the output directory as the root, then **Deploy**.
5. In GitHub: **Actions → "Update streak data" → Run workflow** for the first sync.

From then on every push to `main`, including the bot's data commits, deploys automatically.

## Notes

- The bot's `data.json` commits are authored by `github-actions[bot]`, so they do **not** turn your squares green.
- LeetCode only exposes your 20 most recent accepted solves, so the tracker saves them as it goes.
- Days are counted in `config.timezone`. GitHub decides on its own which day a contribution lands on.
- Data can lag by up to 2 hours. Use **Run workflow** for an instant refresh.
- Open the site with `?demo` to preview a filled-in board.

## Run locally

```sh
$env:GH_TOKEN = "<token>"; node scripts/fetch.mjs   # PowerShell
npx serve .
```
