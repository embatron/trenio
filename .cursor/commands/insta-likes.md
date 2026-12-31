# Like unwatched Instagram stories

Watch the unwatched Instagram Stories of known Trenio trainers from the signed-in `trenioby` account and like each slide that is not already liked.

## Project context

- Follow `.cursor/skills/trenio-insta-likes/SKILL.md` for the whole run.
- This is not `/send-comments` and not `/send-msgs`. Do not comment, follow, reply to a story, or send a direct message.
- Use the shared import Chrome. Leave the window open.
- The only feed is the Stories tray: the row of circles at the top of `https://www.instagram.com/`. Do not open Reels.

## Closed accounts

`latysheu` is closed. Do not open that story. Report it and continue. This does not expire.

## Arguments

The rest of this message is the scope. Follow it.

- No extra words means every unwatched story in the home Stories tray whose author is a known trainer.
- A handle or profile URL means that trainer's stories only, and only while that tray circle is still unwatched.
- A count is the most story slides this run may like.
- «Не лайкай», «только список», and «кроме …» are obeyed.

## Do this now

1. Read the skill and the arguments above.
2. Open `https://www.instagram.com/accounts/edit/` in the shared Chrome. Continue only when the account is `trenioby`. On a login wall, sign in once from `LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop.
3. Collect known trainer handles from `trainer_profiles` and `data/instagram-trainers/index.json`.
4. Open `https://www.instagram.com/`, read the Stories tray, and scroll it to the end. Keep only unwatched circles: a colour ring, not a grey ring. Of those, keep the handles that are known trainers.
5. Open each kept circle from the tray. Watch every slide in the viewer. Like a slide only after it has been watched, and only when it is not already liked. Click Like on the current slide only.
6. Write `data/insta-likes/like_state.json`. On a checkpoint or an action block, stop.
7. Report each slide: author, URL, liked, already, skipped, or failed. Leave the Chrome window open.

## Result

- The run started only after the browser showed the account `trenioby`.
- Every opened story was an unwatched tray circle of a known trainer.
- Each slide stayed on screen and was watched before the like.
- An already watched grey circle was left closed.
- An already liked slide was left as it is.
- A run with no count stops when every matching unwatched tray story is done, or when a checkpoint or action block stops it.
