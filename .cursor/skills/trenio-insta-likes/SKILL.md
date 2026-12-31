---
name: trenio-insta-likes
description: >-
  Watches unwatched Instagram Stories from known Trenio trainers in the home
  Stories tray and likes each slide that is not already liked. This is
  /insta-likes. The tray is the row of circles at the top of
  https://www.instagram.com/. Only a colour ring is opened. A grey ring is
  already watched and stays closed. Reels are out of scope. A count caps how
  many story slides this run may like.
---

# Instagram story likes

Watch the unwatched Instagram Stories of known Trenio trainers from the signed-in `trenioby` account and like each slide that is not already liked. This is `/insta-likes`. It does not comment, follow, or send a direct message.

The Stories tray is the row of circles at the top of `https://www.instagram.com/`. That is the only place this command likes. Reels, the home feed posts, Explore, and a profile Reels tab are out of scope.

A known trainer is an Instagram handle from `trainer_profiles.instagram_handle` or from `data/instagram-trainers/index.json`. The union is the list. Skip `test-trener`, `testtrener`, `trenioby`, and `latysheu`.

An unwatched story is a tray circle with a colour ring. A watched story is a tray circle with a grey ring. Open only the colour rings. Leave every grey ring closed.

## Arguments

The text after `/insta-likes` is the scope.

- No extra words means every unwatched story in the home Stories tray whose author is a known trainer. Scroll the tray to the end.
- A handle, `@handle`, or profile URL means that trainer's stories only, and only while that tray circle is still unwatched. If the circle is already grey, report `skipped` and do not open it.
- A count is the most story slides this run may like. With no count, like every matching unwatched slide.
- «Не лайкай» and «только список» open the tray and write the list. They do not click Like.
- «Кроме …» skips those authors.
- `latysheu` is closed. Do not open that story. Report it and continue.

## Account

Use the shared import Chrome. Call `user-playwright`. List tabs first and reuse an Instagram tab that is already open. Leave the window open. Do not launch a second browser and do not close the window.

If `user-playwright` reports that the profile is already in use, the same Chrome is already listening on `127.0.0.1:9333`. Drive that window. Do not pass `--isolated` and do not start another Chromium.

Open `https://www.instagram.com/accounts/edit/`. Continue only when the signed-in account is `trenioby`. On a login wall, sign in once from `.cursor/skills/trenio-instagram-trainers/LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop. On a checkpoint or an action block, stop the run.

## Watch and like

Open `https://www.instagram.com/`. Read the Stories tray. Scroll it sideways until no new circle appears. Keep only unwatched colour-ring circles whose handle is a known trainer. A grey ring is already watched: skip it.

Open a kept story by clicking that tray circle. Stay in the story viewer. Do not open `https://www.instagram.com/stories/{handle}/` as the way into the tray, because that address can reopen a story that is already watched. If Instagram asks «View story», click that button, then watch.

Watch the story in the viewer, slide by slide:

1. Wait until the current slide is on screen. Read the author and the story URL.
2. Watch that slide. A photo stays on screen for at least 3 seconds. A video plays. Do not skip, do not press next, and do not like before that watch.
3. If the control already says Unlike, or the heart is already filled, leave it and record `already`.
4. Otherwise click Like on the current slide only.
5. Wait until that same slide shows Unlike. If it does not, record `failed`.
6. Move to the next slide of the same trainer only after that slide has been watched. Then open the next unwatched matching circle from the tray. After a like, wait 3–7 seconds. The next wait differs from the previous one.

If a trainer has no unwatched story, record that handle as `skipped` and continue. Do not reply to a story. Do not send a reaction other than Like. Do not open comments. Do not follow.

## State

Write `data/insta-likes/like_state.json` as a list of `{url, author, status, ts}`. Status is `liked`, `already`, `skipped`, or `failed`. A watched grey circle, or a trainer with no story, may store `https://www.instagram.com/stories/{handle}/` with status `skipped`. The directory is gitignored. Do not commit it.

## Do not

- Like from any account other than `trenioby`.
- Like Reels, home-feed posts, or Explore.
- Open or like a story whose tray circle is already grey.
- Like a story whose author is not a known trainer, unless the command named that handle.
- Jump into a story by URL instead of clicking the unwatched tray circle.
- Skip a slide, or like it, before that slide has been watched.
- Click Like on a slide that is not the one on screen.
- Like a slide that is already liked.
- Open, like, or follow `latysheu`.
- Comment, follow, reply to a story, or send a message from this command.
- Treat the run as finished while a matching unwatched tray story is still unliked, unless a count, a checkpoint, or an action block stopped it.

## Flow

```
Like progress:
- [ ] accounts/edit shows trenioby
- [ ] The home Stories tray is open
- [ ] Only unwatched colour-ring circles are opened
- [ ] Grey watched circles stay closed
- [ ] Only known trainer stories are liked
- [ ] Each slide is watched in the viewer before the like
- [ ] Like is clicked only on the current slide
- [ ] Already liked stays liked
- [ ] Checkpoint or action block stops the run
- [ ] Report each slide: liked, already, skipped, or failed
```
