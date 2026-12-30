# Instagram reel likes

Watch Instagram reels of Trenio trainers from the signed-in `trenioby` account and like each one that is not already liked. This is `/insta-likes`. It does not comment, follow, or send a direct message. The generic Reels feed is not the default: that feed is strangers, brands, and unrelated clips.

## Arguments

The text after `/insta-likes` is the scope.

- No handle means every trainer reel. Collect Instagram handles from `trainer_profiles.instagram_handle` and from `data/instagram-trainers/index.json`. The union is the list. Open each profile Reels tab, `https://www.instagram.com/{handle}/reels/`, scroll to the end, and like every reel on that grid.
- A handle, `@handle`, or profile URL means that account's Reels tab only. Open every reel on that grid, scrolling to the end.
- A count is the most reels this run may like. With no count, a trainer run continues until every collected reel is done. A named profile with no count likes every reel on that grid.
- «Не лайкай», «только список», and «кроме …» are obeyed.
- `latysheu` is closed. Do not open that profile and do not like its reels.
- Skip `test-trener`, `testtrener`, and `trenioby`.

Published trainer handles go first, then the other `trainer_profiles` handles, then handles that exist only in the import index. One run does not open `https://www.instagram.com/reels/`.

## Account

Use the shared import Chrome. Call `user-playwright`. List tabs first and reuse an Instagram tab that is already open. Leave the window open. Do not launch a second browser and do not close the window.

Open `https://www.instagram.com/accounts/edit/`. Continue only when the signed-in account is `trenioby`. On a login wall, sign in once from `.cursor/skills/trenio-instagram-trainers/LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop. On a checkpoint or an action block, stop the run.

## Watch and like

For each reel:

1. Wait until the current reel is on screen. Read the author and the reel URL.
2. Watch it for at least 5 seconds. Do not skip straight to the like.
3. If the control already says Unlike, or the heart is already filled, leave it and record `already`.
4. Otherwise click Like on the current reel only. Several reels stay in the page. The Like button of a preloaded reel is the wrong button.
5. Wait until that same reel shows Unlike. If it does not, record `failed`.
6. Move to the next reel. After a like, wait 3–7 seconds. The next wait differs from the previous one.

Skip a reel whose author is `latysheu`. If a profile has no Reels tab, or the grid is empty, record that handle as `skipped` and continue. Do not open comments. Do not follow. Do not reply.

## State

Write `data/insta-likes/like_state.json` as a list of `{url, author, status, ts}`. Status is `liked`, `already`, `skipped`, or `failed`. A profile with no reels may store the profile Reels URL. The directory is gitignored. Do not commit it.

## Do not

- Like from any account other than `trenioby`.
- Like the generic Reels feed unless the command text names that feed.
- Click Like on a reel that is not the one on screen.
- Like a reel that is already liked.
- Open, like, or follow `latysheu`.
- Comment, follow, or send a message from this command.
- Treat a trainer run as finished while a collected trainer reel is still unliked, unless a count, a checkpoint, or an action block stopped it.

## Flow

```
Like progress:
- [ ] accounts/edit shows trenioby
- [ ] Scope is every trainer Reels tab, or the named profile
- [ ] Each reel is watched before the like
- [ ] Like is clicked only on the current reel
- [ ] Already liked stays liked
- [ ] Checkpoint or action block stops the run
- [ ] Report each reel: liked, already, skipped, or failed
```
