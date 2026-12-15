---
name: trenio-send-comments
description: >-
  Leaves one Instagram comment from trenioby under a recent post of an
  unpublished trainer whose direct message from us is still unread. The
  default run writes a plan and does not post. The word approve sends the
  saved batch of 40, at most 15 comments a day, with a random 8–20 minute
  gap, between 10:00 and 21:00 Europe/Minsk. Follows the handles, count, and
  limits written with /send-comments.
---

# Comment under one post

A direct message from `trenioby` often lands in Instagram requests. A comment under the trainer's own post shows up in their notifications. This command leaves one such comment. It is not `/send-msgs`, `/send-claim`, or `/send-ready`.

The comment is two or three short sentences a person could have typed after reading that post. It names one detail from the caption, then asks, once, whether the trainer wants a page in the catalog on trenio.by. The catalog is a way for clients to find them. It is not a favour they do for us.

## Arguments

The text after `/send-comments` is part of the command. Read it before opening Instagram.

- No handles means the saved batch of 40 below, in that order.
- Handles, `@handles`, and `instagram.com` profile URLs are the only recipients. Keep the written order. Do not add anyone else from the saved batch.
- A count takes that many from the start of the saved batch. It does not mean everyone.
- «Не отправляй», «только список», and «кроме …» are obeyed.
- The word `approve` sends the plan. Without `approve`, write `data/send-comments/comment_plan.csv` and stop. Do not type a comment.
- `latysheu` is closed. Report it and do not open the profile.

## Account

Use the shared import Chrome. Call `user-playwright`. List tabs first and reuse an Instagram tab that is already open. Leave the window open. Do not launch a second browser and do not close the window.

If `user-playwright` reports that the profile is already in use, the same Chrome is already listening on `127.0.0.1:9333`. Drive that window. Do not pass `--isolated` and do not start another Chromium.

Open `https://www.instagram.com/accounts/edit/`. Continue only when the signed-in account is `trenioby`. The username field, or the viewer record and the profile link `/trenioby/`, must say that. On a login wall, sign in once from `.cursor/skills/trenio-instagram-trainers/LOGIN.md` and check again. Do not print the password. If the account is anyone else, stop. On a checkpoint or an action block, stop the batch.

## Who

A row is eligible when all of these are still true:

- The live card is `draft`. Published, hidden, archived, declined, and missing cards are skipped.
- The handle is not `latysheu`, `test-trener`, or `embatron`.
- This account has not already left a comment on that profile. The state file and the comment thread both have to be clear.
- Before a send, the direct thread still has our message unread: the last message is from `trenioby`, the other person has not replied, and there is no Seen mark from them. A reply or a Seen mark skips the profile. Leave the outreach mark as it is.

The saved batch was taken from the live site on 10 December 2026: drafts with `outreach_sent_at` set, oldest send first, whose Instagram thread still showed our message unread. 546 drafts had a sent outreach. 413 of those threads were still unread. These 40 are the oldest of that unread set. Thirty of them are also on the `/send-msgs blinders` follow-up list. A comment does not send that follow-up, and this command does not call `mark`.

Read the given name from the live profile when typing. Use it only when the profile name is a Cyrillic given name plus surname, or the bio states the name. Otherwise do not use a name. `sevostyanovalina` is stored as `Aлина`, which is mixed script: do not copy that spelling into a comment.

### Saved batch

1. `pasha_goncharenko_` — Павел, MMA
2. `aleksandrkovtik` — Александр, Минск, тайский бокс
3. `antonina_coach` — Антонина, Минск, бокс
4. `marysavitskaya` — Мария, большой теннис
5. `sabaigym_` — Геннадий, Минск, тайский бокс
6. `sevostyanovalina` — фитнес, no reliable given name
7. `parkuun_` — Алексей, Минск, MMA
8. `krasavin386` — Александр, Минск, фитнес
9. `sharapov.v_boxingcoach` — Виталий, Минск, бокс
10. `andrushkevichdmitrii` — Дмитрий, Минск, тайский бокс
11. `gymnastics_kazantsev` — Андрей, Минск, спортивная гимнастика
12. `kristina_fedyuk_` — Кристина, Минск, акробатика
13. `pavel_silko` — Павел, Брест, бодибилдинг
14. `abramchuklena` — Алёна, Брест, фитнес
15. `karrinaaass` — Карина, Брест, акробатика
16. `anastasia_dlssk` — Анастасия, Пинск, гребля
17. `coach_maryia` — Мария, Минск, большой теннис
18. `jenny.protennis` — Евгения, Минск, большой теннис
19. `royaltennis.kate` — Екатерина, Минск, большой теннис
20. `tennisbelarus` — Илья, Минск, большой теннис
21. `kseniatennis` — Ксения, Минск, большой теннис
22. `berezovik.alena` — Алёна, Минск, водные виды
23. `osip_1996` — Александр, Минск, бодибилдинг
24. `rusalochka_swim` — Анастасия, Минск, плавание
25. `minsk_badminton` — Марина, Минск, бадминтон
26. `m.petrovskaya` — Марина, Минск, водные виды
27. `v_andreychikov` — Владислав, Минск, тайский бокс
28. `andrei_coach` — Андрей, Минск, тайский бокс
29. `ilya.kr4vchenko` — Илья, Минск, питание
30. `po.li.ka` — Полина, Минск, карате
31. `mike_supredka` — Михаил, Минск, кикбоксинг
32. `nikmarloou` — Никита, Минск, джиу-джитсу
33. `k.belogubcev` — Константин, Минск, кикбоксинг
34. `grinevichandrey` — Андрей, Минск, карате
35. `kulebinteam` — Андрей, Минск, тайский бокс
36. `irina_gushenko` — Ирина, Минск, фитнес
37. `andrei_golovach6.4` — Андрей, Минск, пауэрлифтинг
38. `kristi_flexi` — Кристина, Минск, пилатес
39. `luschvs` — Всеволод, Молодечно, фитнес
40. `darinitii` — Дарья, Гродно, тренажёрный зал

## Read the profile

Open `https://www.instagram.com/{handle}/`. The handle in the URL must be that row. Collect the visible name, the bio, whether the profile is private, and the three newest posts without a deep scroll. For each post keep the URL, the time, the first 500 characters of the caption, the comment count, and the type (photo, carousel, or reel).

Skip a private profile, a profile with no posts, and a profile whose three newest posts are all on the stop list. Write the handle and the reason to `data/send-comments/skipped.csv`.

The stop list is a giveaway, a contest, politics, mourning, an ad for a loan or credit, and a family photo of a child. Do not comment there.

If the newest caption is missing or shorter than three words, read the next post. Look at three posts at most.

## Pick the scenario

Use the first post that has a real caption and is not on the stop list. The anchor is one detail from that caption, in our own words, at most twelve words. A pupil's name is allowed only when the caption itself names them, and only in a warm way. A child's post gets a shorter comment.

Priority is top to bottom:

1. **R1, pupil or result.** The caption has a pupil, a medal, a first start, a win, a cup, a competition, or a before/after. Name that result, then the catalog question.
2. **R2, a lesson.** The caption teaches something: technique, a mistake, a how or a why. State that point as the fact. Do not praise how it was explained.
3. **R3, an open intake.** The caption really offers places, a sign-up, or a first free session. Do not invent an intake. Tie the catalog to people already looking for that sport and city.
4. **R4, a personal note.** A workout, a pet, coffee, travel, or a joke. Name that detail. Do not describe the mood of the photo. If the detail does not hold, use R5.
5. **R5, nothing to hang on.** No fake anchor. The catalog question only. On every other R5 comment, one soft line about direct requests is allowed. It is not required, and it is not a complaint that they ignored us.

The typed comment is this text, and nothing before it. Do not retell the caption. Do not review how the post was written. The caption only chooses which post receives the comment.

With a Cyrillic given name:

```
{Имя}, у вас классный акк, и мы очень вас ждем к себе. Вы не будете против, если мы вас к себе на trenio.by добавим? По всей видимости, мы вам писали в direct, но ушло в запросы
```

With no usable name, drop the name and the comma:

```
У вас классный акк, и мы очень вас ждем к себе. Вы не будете против, если мы вас к себе на trenio.by добавим? По всей видимости, мы вам писали в direct, но ушло в запросы
```

Keep this wording. Do not swap «ждем», «акк», or `direct`. Do not add a first sentence about the post. The same words may repeat; the name is the only change, so the 60% limit does not apply to this fixed comment. No `https://`. The site is the words `trenio.by`. There is no em dash and no en dash.

```
// wrong: a review of how the trainer wrote the caption
"После профессионального спорта вы спокойно рассказали, как снова собрали тренировки и питание. Добавим вас в каталог на trenio.by?"

// right: the fixed comment, name only when it is a Cyrillic given name
"Антонина, у вас классный акк, и мы очень вас ждем к себе. Вы не будете против, если мы вас к себе на trenio.by добавим? По всей видимости, мы вам писали в direct, но ушло в запросы"
```

## Plan

Write `data/send-comments/comment_plan.csv` with `username,post_url,scenario,anchor,comment_text,reason` before any send. Without `approve`, stop after the plan. With `approve`, send the rows as written. An operator correction replaces unsent rows before the next send. A comment already on Instagram is left as it is. A comment the operator deleted is not posted again that day.

Create the directory if it is missing. It is gitignored. Do not commit the plan, the state, or the inbox export.

## Send

For each approved row, inside 10:00–21:00 Europe/Minsk:

1. Open `post_url` and wait for the comment field.
2. Read the visible comments. Expand «показать ещё» or «view more» at most twice. If any comment is from `trenioby`, do not type. Mark the profile `done` in the state file. One comment per profile, ever.
3. If the trainer has replied under an older comment of ours, set `reply_detected` and do not answer. A person continues that conversation.
4. Type the planned text one character at a time, 40–90 ms apart. Do not paste the whole comment in one insert.
5. Send. Wait 4–6 seconds. Confirm the comment is visible. Then write `data/send-comments/comment_state.json` as `{username: {status, post_url, ts, comment_text, reply_detected}}`. Status is `done`, `failed`, or `blacklist`.
6. Wait a random 8–20 minutes. The next wait must differ by at least a minute. A skipped profile waits 45–90 seconds.

Two send failures in a row pause the batch for two hours. A third failure blacklists that profile. «Комментарии ограничены» or an action block stops the whole command for 24 hours and is written to the state file.

## Pace of the saved batch

At most 15 comments on one Europe/Minsk date. Places 1–15, 16–30, and 31–40 are three days. Do not start place 16 on the same local day as place 1. When the clock passes 21:00, stop and continue the next day at 10:00 from the first place that is not `done`. The state file is what counts, not a guess from memory.

Do not like, follow, or send a direct message from this command.

## Do not

```ts
// wrong: a review of how the post was written, and a link
"Вы спокойно рассказали, как снова собрали тренировки. Загляните на https://trenio.by";

// right: the fixed comment, nothing about the caption in front
"Мария, у вас классный акк, и мы очень вас ждем к себе. Вы не будете против, если мы вас к себе на trenio.by добавим? По всей видимости, мы вам писали в direct, но ушло в запросы";
```

- Do not post without `approve`.
- Do not comment twice on one profile.
- Do not comment on a profile that is no longer a draft.
- Do not open `latysheu`.
- Do not put a short link, a phone, or `https://` in the comment.
- Do not send the outreach letter or the blinders follow-up from this command.

## Flow

```
Comment progress:
- [ ] accounts/edit shows trenioby
- [ ] Scope is the saved 40, or the handles written with the command
- [ ] Each row is still a draft, and our direct is still unread
- [ ] Read at most three posts and pick R1–R5
- [ ] Write comment_plan.csv
- [ ] Without approve, stop
- [ ] With approve, and only inside 10:00–21:00, send at most 15 today
- [ ] Before typing, the thread has no trenioby comment
- [ ] Wait a different 8–20 minutes
- [ ] Record done, failed, or skipped
- [ ] Report each handle
```
