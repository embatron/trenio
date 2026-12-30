# Like Instagram reels

Watch trainer reels from the signed-in `trenioby` account and like each one that is not already liked.

## Project context

- Follow `.cursor/skills/trenio-insta-likes/SKILL.md` for the whole run.
- This is not `/send-comments` and not `/send-msgs`. Do not comment, follow, or send a direct message.
- Use the shared import Chrome. Leave the window open.
- The generic Reels feed is not the default. Trainer reels are the point of this command.

## Closed accounts

`latysheu` is closed. Do not open that profile and do not like its reels. Report it and continue. This does not expire.

## Arguments

The rest of this message is the scope. Follow it.

- No handle means every trainer reel: handles from `trainer_profiles` and `data/instagram-trainers/index.json`.
- A handle or profile URL means every reel on that account's Reels tab.
- A count is the most reels this run may like.
- «Не лайкай», «только список», and «кроме …» are obeyed.

## Do this now

1. Read the skill and the arguments above.
2. Open `https://www.instagram.com/accounts/edit/` in the shared Chrome. Continue only when the account is `trenioby`. On a login wall, sign in once from `LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop.
3. With no handle, collect the trainer handles and open each `https://www.instagram.com/{handle}/reels/`, scrolling to the end. With a handle, open that profile's Reels tab and collect every reel, scrolling to the end.
4. For each reel, watch it, then like it only when it is not already liked. Click Like on the current reel only.
5. Write `data/insta-likes/like_state.json`. On a checkpoint or an action block, stop.
6. Report each reel: author, URL, liked, already, skipped, or failed. Leave the Chrome window open.

## Result

- The run started only after the browser showed the account `trenioby`.
- Each liked reel was watched first.
- An already liked reel was left as it is.
- A trainer run with no count stops when every collected trainer reel is done, or when a checkpoint or action block stops it.
