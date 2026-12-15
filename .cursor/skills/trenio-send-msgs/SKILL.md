---
name: trenio-send-msgs
description: >-
  Sends the first Instagram direct message from trenioby to imported trainer
  drafts whose message is not sent yet. With no named accounts, takes the
  oldest drafts from the site database and sends only into an empty Instagram
  dialog, with a different 5–10 minute pause after each send. Every
  other letter is two bubbles, and neighboring letters change a few words
  without changing the offer. The argument blinders is the follow-up to the
  saved list of 40 drafts whose one outreach was never opened. Follows the
  handles, limit, and other arguments written with /messages or /send-msgs.
  Checks the signed-in account and the open profile before sending, then
  marks the message on the laptop and on the live site.
---

# Send the first Instagram message

The first message says the page is already prepared and asks whether it may be published. Until the trainer confirms the profile, the letter says the contacts stay hidden. It does not contain the short link. An admin copies that link afterwards from `/admin/trainers` and sends it by hand.

The application letter, for a page that is already prepared, is `/send-claim`. The combined letter, the project plus the page already assembled, is `/send-ready`. Do not send either letter from this command.

## Arguments

The text after `/messages` or `/send-msgs` is part of the command. Read it before opening Instagram. It chooses who is in this run.

- The word `blinders` is the follow-up batch in the Blinders section. It is not a handle. Do not run the empty-dialog list, and do not add other drafts. A count or extra handles written beside `blinders` do not replace that list. «Не отправляй» and «кроме …» still apply.
- Handles, `@handles`, and `instagram.com` profile URLs are the only recipients. Keep the order the user wrote. Do not add the rest of the unmarked drafts.
- A count («только 2», «первых трёх», «одного») takes that many from the oldest unmarked drafts. It does not mean everyone.
- A sentence that skips, delays, or limits someone is followed. «Не отправляй», «только список», «кроме …» means do that and do not send the skipped ones.
- A named account that is already sent, published, hidden, archived, or missing is reported with that reason. Do not replace them with another draft.
- No arguments means every unmarked draft in the site database, oldest `created_at` first. That is the only case for the full list. A named list keeps the written order.

Pass the written handles to the list command so the script applies the same limit:

```bash
IG_ACCOUNT=trenioby ./node_modules/.bin/tsx --env-file=.env scripts/outreach-trainers.ts list handle-one handle-two
```

Each row has `send`. Send only where `send` is true. `sent`, `not-draft`, and `missing` are reported and skipped.

## Do

- Read `.cursor/skills/trenio-vps/SKILL.md` before any server step. Do not print a password, a database URL, a short-link code, or `SYNC_TOKEN`.
- Before the batch, prove the import Chrome window is signed in as `trenioby`. Open `https://www.instagram.com/accounts/edit/` and evaluate `scripts/ig-session.fn.js`. The username field must be exactly `trenioby`. If a login wall is up, sign in once from `LOGIN.md` and check again. If the username is anything else, stop. Do not send.
- Set `IG_ACCOUNT=trenioby` only after that check. `scripts/outreach-trainers.ts` refuses to list or mark without it.
- Send only to a draft whose `outreach_sent_at` is empty and who is inside the arguments above. With no arguments, the list comes from `scripts/outreach-trainers.ts list`, oldest added account first.
- Before typing, the open profile URL must be `https://www.instagram.com/{handle}/` for a handle that is still on that list. If the page is a different account, do not send.
- Send only when that Instagram dialog is empty. The profile header and the empty composer are not messages.
- If the thread already contains this outreach, do not send again. Mark it sent and continue.
- If the thread has any other message, or the profile has no Message button, leave the mark empty and take the next account.
- After a real send, or after finding the outreach already in the thread, run `scripts/outreach-trainers.ts mark {handle}`. That sets the message mark on the laptop and on the live site, and prepares one short link.
- After the batch, run `scripts/sync-remote.ts marks` so every mark on the laptop is on the live site.
- After a real send, wait a random interval from 5 to 10 minutes. The next interval must be a different length, at least 30 seconds away from the previous one. A skipped profile waits 45–90 seconds. Stop the rest of the batch on a checkpoint or a block.
- Every other person in the run gets two bubbles. Odd places stay one bubble. Even places start with the greeting alone, then the rest of the letter. The two bubbles are a few seconds apart. The 5–10 minute pause starts after the second bubble.
- Change a few words from one trainer to the next. Keep the offer: the catalog, the invitation, the question, and that it is free.

## Closed accounts

`latysheu` is closed. Do not open that Instagram profile and do not send any letter there: this outreach, the application welcome, or the prepared-page letter. The list returns `send: false` and `reason: "silent"`. Report it and leave the mark empty. This does not expire.

## Do not

- Open or message `latysheu`. The account is closed.
- Put the `/hi/{code}` link, `{doorUrl}`, or `{gaps}` in the direct message.
- Click Follow, Like, or Comment.
- Mark the link as sent. The link column changes only when an admin copies the link in the trainer table.
- Message a published, hidden, or archived card. The list is drafts only.
- Send the older site text when it still contains `{doorUrl}`, «единую базу», «было бы вам интересно», or «дополнительное продвижение». Use the default outreach instead.
- Start the batch from memory of the last login. The accounts/edit check is required every run.
- Ignore the handles, count, or limits written with the command and message every unmarked draft instead.
- Send into a dialog that already has messages.
- Use one fixed pause, the old 45-second pause, or the old 3–7 minute pause, between sends.
- Send the same wording to every trainer in the run.
- Split every letter, or split two neighbors in a row. Odd places stay one bubble.
- Insert a bubble in one step. A single `insertText`, `execCommand('insertText')`, or paste drops the line breaks. Spaces inside a sentence disappear with them.
- Treat `blinders` as the first letter. That run does not look for an empty dialog, does not send the first letter again, and does not call `mark`.

## Text

Load the saved site text. If it is empty, contains `{doorUrl}`, or is the previous catalog invitation, send `DEFAULT_INSTAGRAM_MESSAGE` from `src/lib/site-texts/defaults.ts`. `outreachTemplate` makes that choice.

```bash
./node_modules/.bin/tsx --env-file=.env -e 'import { loadSiteText } from "./src/lib/site-texts/store.ts"; import { outreachHello, outreachTemplate, outreachWithSiteLink } from "./src/lib/site-texts/defaults.ts"; const run = async () => { console.log(outreachWithSiteLink(outreachTemplate(await loadSiteText("instagram_message")).replaceAll("{hello}", outreachHello("Анна")))); }; run();'
```

The default text starts with `{hello} 👋`. Replace `{hello}` with the trainer's given name and a greeting. A one-bubble letter uses «Анна, добрый день! 👋». A two-bubble letter uses «Анна, здравствуйте! 👋» as the first bubble only. When the given name is empty, the line is «Добрый день! 👋» or «Здравствуйте! 👋». The letter does not include a personal short link.

The words `trenio by` are the site link. Before typing, turn them into `https://trenio.by` with `outreachWithSiteLink` from `src/lib/site-texts/defaults.ts`. Instagram makes that address the link. Do not type the bare words `trenio by` or `trenio.by`. Do not send a bubble until that bubble is complete. The bubble that carries the offer is not sent until the composer contains `https://trenio.by`.

### Pace

After the letter is in the thread, wait a random interval from 5 minutes to 10 minutes. Pick a new length each time, at least 30 seconds away from the previous wait. Do not repeat one length through the run. The two bubbles of one letter do not get this pause: send the second a few seconds after the greeting is visible. A skipped profile waits 45–90 seconds.

### Two bubbles

Count places in the run order, including a profile that is skipped. Place 1, 3, 5, and the other odd places are one bubble. Place 2, 4, 6, and the other even places are two bubbles.

The first bubble is only the greeting: «Анна, здравствуйте! 👋». The second bubble is the rest of the letter, from «Мы только что запустили…», with no second greeting and no second wave. Send it only after the greeting is visible. Mark the handle once, after the second bubble is in the thread.

### Wording

Neighboring letters are not identical. Change a few words. Keep the meaning.

Must stay:

- a greeting with the given name and 👋, or «Добрый день! 👋» / «Здравствуйте! 👋» when the name is empty
- the address `https://trenio.by`
- the project has just launched so people in Belarus can find a trainer by sport and city
- the profile was seen, and the page is already prepared from the Instagram information, but it is not published yet
- if the trainer agrees, the page is placed in the catalog for free
- contacts stay hidden until the profile is confirmed
- later, when it is convenient, the trainer can confirm the profile and edit the page
- the question asking whether the page may be published
- commas and full clauses. A condition uses «если…, то…». There is no em dash and no en dash

May change: «добрый день» and «здравствуйте»; «только что запустили» and «недавно открыли»; «было проще находить» and «проще было находить»; «увидели ваш профиль» and «заметили ваш профиль»; «уже подготовили» and «уже собрали»; «Если вы не против, то» and «Если вы согласны, то»; «Можно разместить?» and «Мы можем её разместить?».

Do not add a sport, a city, a price, or a short link. Do not write «я из команды». Do not drop the prepared page, the hidden contacts, the later confirmation, the fact that it is free, or the question.

### Line breaks

Keep the letter's line breaks in every bubble, including the follow-up. Paragraphs are separated by a blank line. Instagram drops those breaks when the whole letter is inserted at once (`insertText` of the full string, `execCommand('insertText')`, or one paste). The paragraphs then run together and the spaces inside a sentence disappear. Do not send that.

Type one line at a time. Split the bubble on `\n`. For a line that has text, insert only that line. Then press Shift+Enter, including after a blank line, and skip Shift+Enter after the last line. Enter without Shift sends the message. Before Send, read the composer. It must equal that bubble: the same lines, a blank line between paragraphs, and the spaces inside each sentence. If a break is missing, clear the composer and type it again. Do not click Send until that check passes.

```ts
// wrong: one insert glues the paragraphs together
insertText(letter);

// right: one line, then Shift+Enter, including the blank line
insertText("Мы увидели ваш профиль и уже подготовили для вас страницу по информации из Instagram, но пока не публиковали её.");
press("Shift+Enter");
press("Shift+Enter");
```

A thread already contains this outreach when it has `trenio.by` and a greeting («добрый день», «здравствуйте», or the older «Добрый день!)»).

## Blinders

`/send-msgs blinders` and `/messages blinders` send one follow-up to the 40 drafts below. These people already have the first letter. The thread had exactly one message from `trenioby`, that message contained `https://trenio.by`, and the other person had no Seen mark. They are the oldest such drafts by the date the card was added, from 5 November 2026 through 8 November 2026.

This is not the empty-dialog run. Do not call `scripts/outreach-trainers.ts list` for this batch. Do not send the first letter again. Do not call `mark`. The first mark stays as it is. Do not paste a short link.

### Recipients

Keep this order. Read the given name from the live card when typing. When that given name is the handle, greet with the handle. Do not invent another name. `sevostyanovalina` is stored as `Aлина`.

1. `sevostyanovalina`
2. `antonina_coach`
3. `aleksandrkovtik`
4. `sabaigym_`
5. `pasha_goncharenko_`
6. `sharapov.v_boxingcoach`
7. `parkuun_`
8. `krasavin386`
9. `ostroshapkin_sergei`
10. `dojodogxroutine`
11. `dmitrypiasetsky`
12. `andrei_coach`
13. `jackson_wtf`
14. `kulebinteam`
15. `grinevichandrey`
16. `alexzl_7002`
17. `k.belogubcev`
18. `nikmarloou`
19. `mike_supredka`
20. `leshkoandrey`
21. `v_andreychikov`
22. `m.petrovskaya`
23. `berezovik.alena`
24. `zhukouskaya_tennis`
25. `kseniatennis`
26. `tennisbelarus`
27. `royaltennis.kate`
28. `jenny.protennis`
29. `coach_maryia`
30. `anastasia_dlssk`
31. `greblya.orsha.trener`
32. `anna_birul`
33. `karrinaaass`
34. `abramchuklena`
35. `pavel_silko`
36. `nastia.koralchuk`
37. `kristina_fedyuk_`
38. `gymnastics_kazantsev`
39. `andrushkevichdmitrii`
40. `minsk_badminton`

### Before each follow-up

The account check is the same as the first letter. The open profile URL must be that handle. The live card must still be `draft`. A published, hidden, archived, declined, or missing card is skipped.

Open the existing thread. Send only when all of these are still true: exactly one message, that message is from `trenioby`, its body contains `https://trenio.by`, and there is no Seen mark from the other person. A reply, a second message, a read receipt, or the follow-up sentence «не видели прошлое сообщение» means skip. Leave the first mark untouched.

### Follow-up text

One bubble for every person. Do not split it into the greeting and the body. Type it with the line-break rule above, so each blank line below stays a blank line in Instagram.

`{hello}` is «Анна, здравствуйте! 👋» for the given name Анна, or «Здравствуйте! 👋» when the given name is empty. Neighbors may use «добрый день» instead of «здравствуйте». The reminder sentence stays word for word.

```
{hello} Скорее всего, что вы не видели прошлое сообщение.

Мы, каталог тренеров https://trenio.by, очень хотим разместить ваш аккаунт у себя. Проект только что запущен, чтобы людям в Беларуси было проще находить тренеров по направлению и городу.

Мы увидели ваш профиль и уже подготовили для вас страницу по информации из Instagram, но пока не публиковали её.

Если вы не против, то мы бесплатно разместим страницу в каталоге. Пока профиль не подтверждён, контакты будут скрыты, а позже, когда вам будет удобно, вы сможете подтвердить его и управлять страницей самостоятельно.

Можно разместить?
```

Change a few words from one trainer to the next, only inside the paragraphs after the reminder. Keep the catalog sentence, the prepared page, the free placement, the hidden contacts, the later confirmation, the question, and `https://trenio.by`.

May change: «только что запущен» and «недавно открыт»; «было проще находить» and «проще было находить»; «увидели ваш профиль» and «заметили ваш профиль»; «уже подготовили» and «уже собрали»; «Если вы не против, то» and «Если вы согласны, то»; «Можно разместить?» and «Мы можем её разместить?».

There is no em dash and no en dash. A condition stays «если…, то…».

### Pace

After a real follow-up, wait a random interval from 5 to 10 minutes. The next interval must be a different length, at least 30 seconds away from the previous one. A skipped profile waits 45–90 seconds. Stop the rest of the batch on a checkpoint or a block. Do not sync marks for this batch, because nothing new is marked. Close the Instagram tab when the batch ends and leave the Chrome window open.

## Flow

```
Send progress:
- [ ] If the argument is `blinders`, follow the Blinders section and skip the rest of this list
- [ ] accounts/edit username is trenioby
- [ ] Read the arguments and keep only that scope. `latysheu` is closed: report `silent` and do not open it
- [ ] List that scope, oldest added account first when no handles were named
- [ ] For each handle in scope: the open profile is that handle and the mark is still empty
- [ ] If our outreach is already in the thread, mark sent and skip
- [ ] If the dialog has any other message, or there is no Message button, skip and leave the mark empty
- [ ] If the dialog is empty, type the outreach and send it. Even places are two bubbles
- [ ] Wait a different 5–10 minutes after that send
- [ ] Mark sent locally and on the live site
- [ ] Sync every mark
- [ ] Report handle, sent or already there, and that the link is ready to copy
```

### 1. Account

`browser_navigate` to `https://www.instagram.com/accounts/edit/`. Evaluate the function in `scripts/ig-session.fn.js`. Continue only when `username` is `trenioby`. On a login wall, sign in from `LOGIN.md` in that same window, then open accounts/edit again. Do not print the password. On a checkpoint, stop the batch.

### 2. List

From the repo root, after the account check:

```bash
IG_ACCOUNT=trenioby ./node_modules/.bin/tsx --env-file=.env scripts/outreach-trainers.ts list
```

With no arguments, each row is a draft from the site database with an Instagram handle and an empty message mark, oldest `created_at` first. With arguments, pass those handles and send only rows whose `send` is true. `{ "ok": false, "reason": "account" }` means the account check was skipped. Stop.

### 3. Check the profile

`browser_navigate` to `https://www.instagram.com/{handle}/`, then `browser_snapshot`. The handle in the URL must be the row you are about to message, and that row must still be in the list. Open Message (the button may be «Message» or «Написать»). Read the thread. Treat the outreach as already sent when the thread from `trenioby` contains `trenio.by` and a greeting («добрый день», «здравствуйте», or the older «Добрый день!)»). Do not send a second copy. Any other message means the dialog is not empty: do not type, do not mark, and take the next account. No Message button is the same skip.

### 4. Send

Click the composer and type the outreach with the line-break rule. The words `trenio by` are already replaced by `https://trenio.by`. On an even place, send «Имя, здравствуйте! 👋» first, wait until that greeting is visible, then type the rest the same way. Wait until `https://trenio.by` is visible in the thread. Do not attach the short link. Then wait a random 5–10 minutes before the next profile, and choose a different length from the previous wait, at least 30 seconds away. A skipped profile waits 45–90 seconds.

### 5. Mark

```bash
IG_ACCOUNT=trenioby ./node_modules/.bin/tsx --env-file=.env scripts/outreach-trainers.ts mark {handle}
```

A result of `{ "ok": true }` means the message mark is stored on the laptop and on the live site, and the short link exists. The admin copies it from the link icon. The visit column changes when the trainer opens that link.

### 6. Sync

```bash
./node_modules/.bin/tsx --env-file=.env scripts/sync-remote.ts marks
```

`{ "ok": true }` means the live site accepted the marks. Exit 2 means the route is not deployed yet; each `mark` already wrote the database through the server fallback. Do not print tokens.

### 7. Report

One line per handle: name, sent or already present, and that the short link is ready in the trainer table. Close the Playwright page when the batch ends.
