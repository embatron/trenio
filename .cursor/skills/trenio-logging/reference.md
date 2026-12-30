# Journal reference

## Domains

`auth` `email` `sms` `account` `form` `map` `geo` `api` `system` `message` `ajax` `client` `admin` `catalog`

## Actions

| Action | When |
| --- | --- |
| `auth.login` | Email or nick login, including honeypot denial |
| `auth.sms.request` / `auth.sms.confirm` | SMS login |
| `auth.telegram` / `auth.telegram.webapp` | Telegram login |
| `auth.login.google` / `auth.signup.google` | Google sign-in. The code, token, and client secret are not stored |
| `auth.login.yandex` / `auth.signup.yandex` | Yandex sign-in. The code, token, client secret, and portrait bytes are not stored |
| `auth.login.apple` | Sign in with Apple. The identity token and authorization code are not stored |
| `auth.device` | APNs token register and unregister. The token itself is not stored in the journal |
| `auth.telegram.link` / `auth.telegram.unlink` | Bind or unbind Telegram on the signed-in account. No initData and no widget payload |
| `auth.signup` / `auth.logout` | Email registration and logout |
| `auth.signup.sms` | Phone registration: SMS request and confirm |
| `auth.signup.telegram` / `auth.signup.telegram.webapp` | Telegram registration |
| `auth.signup.credentials` | Mailbox and password saved after phone or Telegram signup. The password is not stored |
| `auth.password.forgot` / `auth.password.reset` | Email reset. The token is not stored |
| `auth.password.forgot_sms` / `auth.password.reset_sms` | SMS reset |
| `auth.email.verify` | Email confirmation |
| `account.email.request` / `account.email.confirm` | Account email change |
| `club.admin.invite` / `club.admin.revoke` / `club.admin.accept` | Club owner assigns or removes a club admin, or the admin opens the link. The invite token is not stored |
| `account.phone.request` / `account.phone.confirm` | Account phone. A signed Telegram contact uses `account.phone.confirm` and does not store the contact string, initData, or a widget payload. That path does not write Telegram |
| `trainer.email.confirm` / `trainer.telegram.confirm` | Overview confirms the login email (same address on the card) and Telegram. A Belarus mobile inside the signed Telegram payload can be stored with the confirm. The log has no phone digits. A phone-only share does not use this action |
| `account.password.change` / `account.avatar` / `account.name` / `account.mail` / `account.push` / `account.club_legal` | Cabinet settings. `account.mail` stores the kind and whether it is on, not a letter. `account.push` stores only whether phone notices are on. `account.club_legal` stores the filled field keys, not the UNP, the legal name, the address, or the requisites |
| `account.delete` | The person deleted their own account. Account data stays for six months. The journal rows stay, including subject, IP, and user-agent. No message text |
| `account.restore` | The person confirmed restoration on the login page. A session starts |
| `account.purge` | The six-month hold ended. Written with the old email before the account is anonymized. No message text |
| `email.preference` | A message or review letter was not sent because that kind is off |
| `email.notice` | A service notice was skipped or failed: unverified mailbox, new browser, password, closed account, card status. No letter body |
| `account.verify` | Verification turned on. The message names the channel (letter, email code, SMS, Telegram, Google, Yandex, Apple, signup, or the short link) and says the actor is not staff. A row is written only when `verified` flips. No code, link, or phone |
| `account.publish` | A confirmed trainer published the card: short-link letter or SMS, Google or Yandex on that link, or the cabinet. The message names the channel, says the actor is not staff, and says verification came with it. The catalog line `trainer.appear` stays the short «Тренер появился на сайте.» |
| `account.claim` | Trainer claim. A short-link SMS code uses the same action, with a masked phone and no code. A profile letter that does not open is `denied`: `missing`, `used` (a later letter named another mailbox), `owned`, or `closed`. The letter has no clock. The row has the slug and the mailbox, not the link. A still-valid letter is one info row, «Ссылка из письма ещё действует», before the POST that publishes the card. A phone link on the same short URL is the same action: the subject is the masked mobile, the token and the full number stay out. «Ссылка на телефон ещё действует» is the peek. «Ссылка открыла профиль. Телефон подтверждён.» is the POST that publishes the draft |
| `account.password` | Password chosen after the short Instagram link. The row has no password |
| `email.send` / `email.dev` / `email.review` | Postfix or Resend, dev console, review mail. The letter is HTML. Do not store the body, a code, or a link. A profile letter has no clock. When that send retires letters for another mailbox, a second row stores `retired` |
| `sms.send` / `sms.dev` | SMS.BY, or the dev console without the code |
| `sms.message` | One daily message SMS for a phone login, the card owner or the plain user. No message body and no link |
| `sms.session` | One day-before training reminder SMS. No message body and no link |
| `form.welcome` / `form.review` / `form.trainer_admin` / `form.trainer_profile` / `form.trainer_contacts` / `form.nick_support` / `form.unconfirmed_contact` / `form.club_claim` / `form.about` | Public and cabinet forms. `form.trainer_contacts` stores Instagram and Telegram on the trainer card. `form.welcome` sends the same contacts to `SITE_EMAIL` and awaits the insert only after that letter is accepted. A refused letter is `outcome: failure` and leaves no row. The journal still has no letter body. `target` is the Instagram or Telegram handle. A phone is `subject` as a mask, and a phone-only welcome leaves `target` empty. The welcome row stores `+375 29 123-45-67`, not the raw field. A honeypot is `denied` with `reason: honeypot` and no handle. An Instagram that already has a card is still a welcome row and a letter. The form does not open the short link and does not attach the card. «У меня не Instagram» and «Создать свой профиль вручную» open `/join/account` and do not write `form.welcome`. The account mailbox, when it is a real address, is `subject`. The short-link code is not stored. `auth.signup` from `/join/account` stores `intent: trainer_create` and no password. A honeypot there is `denied`. Opening the draft after the letter is `trainer.add` with `source: self`. A failure while creating that draft is `account.claim` and still lets the confirmed person in. `form.nick_support` is a nick-change request: the row stores the slug and the character count, not the request text. `form.unconfirmed_contact` is the note from a gray contact on an unconfirmed profile: `target` is the slug, `context.chars` is the length, and the message stays out of the row. `subject` is a real mailbox or a masked phone. A honeypot is `denied` and sends nothing. `form.club_claim` is the owner note from an unconfirmed club page: `target` is the club slug, `context.chars` is the length, and the message and the full phone stay out of the row. `subject` is the mailbox when one was typed, otherwise a masked phone. A honeypot is `denied` and sends nothing. A confirmed club is refused. `form.about` is a question from `/about` or `/contacts`. `subject` is the mailbox. `context.page` is `about` or `contacts`. `context.chars` is the length. The question text stays out. A honeypot is `denied` and sends nothing. |
| `map.area` | `listMapAreaFn` |
| `map.locate` | Browser geolocation on `/map` and `/search`. Warn only. The visitor sees no note. The row has no coordinates. |
| `geo.cache.read` / `geo.cache.write` / `geo.profile` / `geo.suggest` / `geo.visitor` | Geocoder, address suggestions, and visitor place. `geo.suggest` and `geo.profile` log a failure when the map service does not answer. The row does not store the address text |
| `message.send` / `message.file` / `message.ensure` / `message.close` / `message.reopen` / `message.report` / `message.dismiss` / `message.block` / `message.notify` / `message.push` / `message.welcome` | Message mutations, attachment upload, and notices. `message.welcome` is the portal greeting to a new trainer. Log the size and extension, not the file name, the file body, or the welcome text. A download is logged only when it fails |
| `message.list` / `message.thread` / `message.read` / `message.unread` / `message.hide` | Failures only |
| `admin.review` | Review publish or reject |
| `admin.welcome` | Staff marks a trainer application done or rejected. The row stores the handle or the application id, not the phone |
| `admin.trainer_outreach` | The first Instagram outreach was marked sent. The row stores the slug, not the message |
| `admin.sync_marks` | The laptop synced message, link, and visit marks. The row stores the count, not the short link |
| `admin.sync_trainer` | The laptop synced one imported draft and its photos. The row stores the handle |
| `admin.sync_trainers` | The laptop synced trainer cards, catalog status, and message marks. A row stores the handle, the changed field keys, headline and bio lengths, and photo and certificate counts. A confirmed card that was left with its owner stores the same summary with `kept`. The card text, a phone, an email, and the short link stay out |
| `admin.sync_welcomes` | The laptop copied trainer applications from the live site. The row stores how many were added or updated, not the phone, Telegram, or Instagram |
| `admin.trainer_invite` | Staff copied the trainer's short link. The row stores the slug, not the link. A draft or an unowned profile that staff published without verification stays allowed. An owned, hidden, archived, or declined profile is `denied` |
| `admin.trainer_invite_sent` | The copied short link was marked sent. The row stores the slug, not the link |
| `admin.trainer_remove` | A trainer profile was removed from the portal. The row stores the slug |
| `admin.trainer_verify` | Staff turned verification on or off in the card, or accepted the SMS code there. The message says сотрудник and the channel. A trainer confirmation stays `account.verify` |
| `admin.trainer_publish` | Staff published or unpublished the card from the editor, the unverified switch, or the mailbox bind. The message says сотрудник, the channel, and whether verification is on. The switch leaves verification off |
| `trainer.add` / `trainer.sync` | A trainer card was inserted, or an import updated an existing card. The row stores the slug, status, and source. Card text stays out |
| `trainer.appear` / `trainer.withdraw` | The card entered or left the public catalog. Timestamp is `created_at` |
| `catalog.trainer_preview` / `catalog.trainer_edit` / `catalog.trainer_save` / `catalog.trainer_publish` | Profile preview and edit links. An unowned draft or published-unverified profile keeps the confirmation door. After the card has an owner, a published link opens the public trainer URL without claim controls. A missing link is `denied`. Tokens and URLs stay out of the row |
| `catalog.list` | Published catalog list failed. Success is not stored |
| `catalog.sitemap` | The sitemap could not read published trainer profiles. The rest of the file is still served. Success is not stored |
| `catalog.contact` | A phone, Instagram, or Telegram click could not be stored. Success is not stored. The row has the slug, not the phone number |
| `catalog.like` | A user or a trainer liked or unliked a published trainer card. The row stores the slug and whether the like is on. The list of the viewer's own likes and the trainer cabinet history are not stored. Who liked whom, and when, stays in `account_likes` |
| `catalog.live` | A cabinet pull of likes, favorites, or statistics failed. Success is not stored |
| `catalog.share` | The messenger card could not be drawn. A missing trainer photo or category picture is a 404 and is not stored |
| `catalog.claim` | Welcome-link side effect failed |
| `system.ready` / `system.unhandled` / `system.ssr` / `system.purge` / `system.probe` | Process and unhandled errors |
| `trainer.revision` | A trainer card's watched text or fields changed. The message names the source. Context stores field keys, not the bio, a phone, or a token. The snapshot is `trainer_revisions`, capped at 100 per card. The portrait, photos, and certificates keep their paths |
| `club.revision` | A club card's watched text or fields changed. Context stores field keys, not the about text or a phone. The snapshot is `club_revisions`, capped at 200 per card. Staff read the diff on `/admin/clubs/$slug` |
| `club.plan` | Staff set or cleared the club account paid-until date. The row stores the owner mailbox and how many clubs that date covers. The date itself may appear in the message |
| `club.trainer` | A club added, copied, removed, or reordered trainers. The row stores the hall or card slug and, on reorder, the count. Names stay out |
| `trainer.blog.create` / `trainer.blog.save` / `trainer.blog.publish` / `trainer.blog.unpublish` / `trainer.blog.delete` / `trainer.blog.image` / `trainer.blog.moderate` / `trainer.blog.hide` | A trainer article was created, saved, sent to moderation, returned to draft, deleted, or given a photo. Staff publish, reject, or hide it. The row stores the post id and the status. The article text stays out. List, read, and tag lookups log failures only |
| `form.blog.vote` / `form.blog.comment.vote` | An account marked an article useful, or marked a comment up or down. A guest is refused. The row stores the post or comment id and the direction. The comment text stays out |
| `system.image` | TinyPNG failed while storing an upload. The original sharp file is kept. The API key is not stored |
| `ajax.http` / `ajax.network` | Browser fetch failure. `ajax.http` is a response of 500 or higher. `ajax.network` is a fetch that threw while the page stayed open. An abort, or a failure after the page starts leaving, is not a row |
| `client.error` / `client.rejection` / `client.boundary` | Browser exception |

## Where to look

| Symptom | Open |
| --- | --- |
| Login, signup, password, email code | `src/lib/auth/functions.ts`, `src/auth/service.ts` |
| SMS | `src/auth/sms.ts`, `src/auth/otp.ts` |
| Mail body leaked or mail failed | `src/lib/mail/send.server.ts` |
| Message send or notify | `src/lib/messages/functions.ts`, `src/lib/messages/notify.ts` |
| Map frame | `src/lib/catalog/map-trainers.ts` |
| Address or visitor city | `src/lib/geo/resolve.ts`, `src/lib/catalog/visitor-place.ts` |
| Blank 500 page | `src/start.ts`, `src/server.ts` |
| Browser error with no server row | `src/lib/log/client-reporter.ts` |
| Staff «Логи» tab | `src/lib/log/journal.ts` |
| Staff «История» tab | `src/lib/catalog/trainer-revision.ts`. Snapshots, not this journal |

## Redaction

`redactContext` replaces values whose keys match password, token, secret, otp, cookie, session, body, text, html, or `code`. `safeRoute` drops the query string. Stacks are truncated to 4000 characters and bearer tokens are stripped. Journal rows have no expiry.

`trainer_journal` keeps the trainer copy. Copied actions are `trainer.*`, `catalog.trainer*`, `admin.trainer*`, `form.trainer*`, `form.nick_support`, `form.welcome`, `account.claim`, `account.password`, and `message.welcome`. Auth, account, SMS, and service-mail actions are copied only when the actor is a trainer or a club, or owns the card. Map frames, polls, and message bodies are not copied. The row stores the timestamp, slug, actor, and redacted message. It does not store a stack, IP, or letter.
