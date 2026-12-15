# Comment under a trainer post

Leave one Instagram comment from `trenioby` under a recent post. The trainer is an unpublished draft whose direct message from us is still unread. The comment refers to that post and asks, once, about a page in the catalog.

## Project context

- Follow `.cursor/skills/trenio-send-comments/SKILL.md` for the whole run.
- This is not `/send-msgs`, `/send-claim`, or `/send-ready`. Do not send a direct message and do not call `mark`.
- Without the word `approve`, write the plan and do not post.
- With `approve`, post only the planned text, at most 15 comments on one Europe/Minsk day, between 10:00 and 21:00, with a different pause of 8–20 minutes after each comment.

## Closed accounts

`latysheu` is closed. Do not open that profile. Report it and leave it out. This does not expire.

## Arguments

The rest of this message is the scope. Follow it.

- No handles means the saved batch of 40 in the skill, in that order. Places 1–15, 16–30, and 31–40 are three separate days.
- Handles and profile URLs are the whole batch, in the written order.
- A count takes that many from the start of the saved batch.
- «Не отправляй», «только список», and «кроме …» are obeyed.
- `approve` is the only permission to post. Any other run stops after `data/send-comments/comment_plan.csv`.

## Do this now

1. Read the skill and the arguments above.
2. Open `https://www.instagram.com/accounts/edit/` in the shared import Chrome. Continue only when the account is `trenioby`. On a login wall, sign in once from `LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop. If the Playwright tools report the profile is already in use, use the Chrome already listening on `127.0.0.1:9333`. Do not open a second browser.
3. Keep the written scope. A live card that is not `draft` is skipped. Before a post, the direct thread must still show our message unread: no reply and no Seen mark.
4. Read at most three recent posts. Pick the post from the skill. The comment itself is the fixed text in the skill. Do not put a sentence about the caption in front of it.
5. Write `data/send-comments/comment_plan.csv`. The site is the words `trenio.by`, never `https://`. The fixed comment may repeat; only the given name changes.
6. If the arguments do not include `approve`, stop and report the plan.
7. If they do, send only inside the daily window and the cap of 15. Before typing, read the comments under that post. Any existing `trenioby` comment marks the profile done and skips it. Type the planned text one character at a time. Confirm it is visible. Record the result in `data/send-comments/comment_state.json`.
8. Wait a random 8–20 minutes that differs from the previous wait. A skip waits 45–90 seconds. On an action block, stop for 24 hours.
9. Report each handle: planned, posted, skipped, or failed. Leave the Chrome window open.

## Result

- The run started only after the browser showed the account `trenioby`.
- Only the saved batch, or the handles written with the command, were handled.
- A plan file exists. Comments were posted only when the command included `approve`.
- At most one comment per profile, at most 15 on that local day, each one tied to a real post.
