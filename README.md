# Streak 2027

One commit and one LeetCode problem every day of 2027, plus one LinkedIn post a week.
The site is a wall calendar crossed off in red marker: a commit draws `/`, a solved problem draws `\`, a full day is an X.

## How it works

```
every 2h        update.yml → fetch GitHub, LeetCode, Telegram → commit data.json ─┐
9 PM / 11 PM    remind.yml → Telegram nudge if a box is still empty               │
Sunday 7 PM     remind.yml → Telegram nudge if no LinkedIn post this week         │
you push        code changes ─────────────────────────────────────────────────────┤
                                                                                   ▼
                                                        Vercel redeploys on every push to main
```

- **GitHub**: the contribution calendar (same green squares as your profile), plus commit messages from **public** repos. Private repos count toward the squares, but their names and messages never reach this public site.
- **LeetCode**: accepted submissions from your public profile.
- **LinkedIn**: send the post link to your Telegram bot. It's logged for that week within 2 hours, and the bot replies to confirm.
- **Share image**: the "Download this week's image" button saves a 1200×1200 PNG of the week for the post.

All times are Indian Standard Time (`timezone` in `config.json`).

## Setup

1. `config.json`: usernames, timezone, and `site_url` (your Vercel URL, used in Telegram messages and the share image).
2. Repo secret **`GH_PAT`**: classic token with only `read:user`, so private contributions count.
3. Vercel: **Add New → Project → import the repo**, Framework **Other**, no build command, **Deploy**.

### Telegram reminders

1. In Telegram, open **@BotFather**, send `/newbot`, pick a name, and copy the token.
2. Open your new bot and send it any message.
3. Get your chat id (PowerShell):
   ```powershell
   $env:TELEGRAM_BOT_TOKEN = "<token>"; node scripts/remind.mjs --chat-id
   ```
4. Add repo secrets **`TELEGRAM_BOT_TOKEN`** and **`TELEGRAM_CHAT_ID`**.
5. **Actions → Telegram reminders → Run workflow** (test on). You should get a message.

| When (IST) | What |
|---|---|
| 9:00 PM daily | Sent only if the commit or the problem is still missing |
| 11:00 PM daily | Last call, same rule |
| 7:00 PM Sunday | Sent only if no LinkedIn post is logged this week |
| 8:00 AM, 1 January | Kickoff message for day 1 |

GitHub can start scheduled runs a few minutes late.

## Notes

- The bot's `data.json` commits are authored by `github-actions[bot]`, so they don't turn your squares green.
- The bot commits often, so run `git pull` before you push.
- LeetCode only exposes your 20 most recent accepted solves, so the tracker saves them as it goes.
- Open the site with `?demo` to see a filled-in board.

## Run locally

```powershell
$env:GH_TOKEN = "<token>"; node scripts/fetch.mjs
npx serve .
```
