import { randomBytes, scryptSync } from "node:crypto";

import postgres from "postgres";

import { scriptEnv } from "./app-db";
import { expect, test, type Page } from "./fixtures";

function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

async function enterPassword(page: Page, email: string, password: string) {
  const mail = page.getByPlaceholder("you@example.com");
  await mail.waitFor();
  await page.waitForFunction(() => {
    const input = document.querySelector('input[placeholder="you@example.com"]');
    return !!input && Object.keys(input).some((key) => key.startsWith("__reactFiber") || key.startsWith("__reactProps"));
  });
  await mail.pressSequentially(email);
  await page.getByPlaceholder("Введите пароль").pressSequentially(password);
  await page.locator("form.auth-form").getByRole("button", { name: "Войти" }).click();
}

async function signIn(page: Page, email: string, password: string, redirect = "/me/trainers") {
  await page.goto(`/auth/login?redirect=${encodeURIComponent(redirect)}`);
  await enterPassword(page, email, password);
  const path = redirect.split("?")[0];
  await page.waitForURL((url) => url.pathname === path || url.pathname.startsWith(`${path}/`));
}

async function sendComposer(page: Page, text: string) {
  const editor = page.locator(".direct-composer [contenteditable='true']");
  await editor.click();
  await editor.evaluate((field, value) => {
    field.textContent = value;
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }, text);
  await page.locator(".direct-composer__send").click();
  await expect(page.locator(".direct-log").getByText(text)).toBeVisible();
}

test("a club publishes its trainer only after the club mailbox is confirmed", async ({ page }) => {
  test.setTimeout(150_000);
  const databaseUrl = scriptEnv().DATABASE_URL;
  expect(databaseUrl, "the dev server database").toBeTruthy();
  const sql = postgres(databaseUrl!, { max: 1 });
  const tag = randomBytes(3).toString("hex");
  const password = `Club-${tag}-Aa1`;
  const email = `club.trainer.${tag}@example.com`;
  const clientEmail = `club.guest.${tag}@example.com`;
  const message = `Хочу на первую тренировку ${tag}`;
  const slug = `e2e-club-${tag}`;
  const given = `<script>alert(1)</script> ${"Ёё".repeat(12)}`;
  const errors: string[] = [];
  const dialogs: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  let profileId: string | null = null;
  let ownerId: string | null = null;
  let clientId: string | null = null;

  try {
    const [owner] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, first_name, last_name, status)
      values (${email}, ${passwordHash(password)}, now(), 'Клуб', 'Тест', 'active')
      returning id
    `;
    ownerId = owner.id;
    await sql`insert into user_roles (user_id, role) values (${owner.id}, 'user'), (${owner.id}, 'club')`;
    const [client] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${clientEmail}, ${passwordHash(password)}, now(), now(), 'Гость', 'Тест', 'active')
      returning id
    `;
    clientId = client.id;
    await sql`insert into user_roles (user_id, role) values (${client.id}, 'user')`;
    const [profile] = await sql<{ id: string }[]>`
      insert into catalog_profiles (kind, slug, status, city, city_slug)
      values ('club_branch', ${slug}, 'draft', 'Минск', 'minsk')
      returning id
    `;
    profileId = profile.id;
    await sql`
      insert into club_branches (profile_id, name, sports)
      values (
        ${profile.id},
        ${`Клуб ${tag}`},
        ${JSON.stringify([{ slug: "boks", parentSlug: "edinoborstva", label: "Бокс" }])}::jsonb
      )
    `;
    await sql`
      insert into club_memberships (profile_id, user_id, role, status)
      values (${profile.id}, ${owner.id}, 'owner', 'active')
    `;

    await signIn(page, email, password);
    const form = page.locator("form.club-owned-trainer");
    const name = form.getByRole("textbox", { name: "Имя" });
    await name.waitFor();
    await page.waitForFunction(() => {
      const input = document.querySelector("form.club-owned-trainer input");
      return !!input && Object.keys(input).some((key) => key.startsWith("__reactFiber") || key.startsWith("__reactProps"));
    });

    await name.fill(given);
    await form.getByRole("textbox", { name: "Фамилия" }).fill(`Тест${tag}`);
    await form.getByRole("textbox", { name: "Заголовок" }).fill("Тренер по боксу");
    const bio = form.locator("[contenteditable='true']");
    await bio.click();
    await bio.fill("Ёжик учит боксу спокойно и без спешки");
    const sport = form.getByRole("combobox", { name: "Виды спорта" });
    await sport.fill("бокс");
    await form.getByRole("option", { name: /^Бокс/ }).click();
    const city = form.getByRole("combobox", { name: "Город" });
    await city.fill("Минск");
    await form.getByRole("option", { name: "Минск", exact: true }).click();
    const create = form.getByRole("button", { name: "Создать тренера" });
    await page.waitForFunction(() => {
      const button = [...document.querySelectorAll("form.club-owned-trainer button")].find(
        (node) => node.textContent?.trim() === "Создать тренера",
      );
      return !!button && Object.keys(button).some((key) => key.startsWith("__reactProps") || key.startsWith("__reactFiber"));
    });
    await create.click();
    await page.waitForURL(/\/me\/trainers\/[^/]+$/);

    expect(await page.locator("script", { hasText: "alert(1)" }).count()).toBe(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.getByText("Сначала подтвердите почту или телефон клуба.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Опубликовать" })).toBeDisabled();

    const [saved] = await sql<{ first_name: string; status: string; slug: string }[]>`
      select first_name, status, slug
      from trainer_profiles
      where owner_user_id = ${ownerId} and created_source = 'branch_created'
    `;
    expect(saved?.first_name).toBe(given);
    expect(saved?.status).toBe("draft");
    expect(saved?.slug.includes("<")).toBe(false);
    expect(saved?.slug.includes("e")).toBe(true);

    await sql`update users set email_verified_at = now() where id = ${ownerId}`;
    await page.reload();
    const publish = page.getByRole("button", { name: "Опубликовать" });
    await expect(publish).toBeEnabled();
    await page.waitForFunction(() => {
      const button = [...document.querySelectorAll("form.club-owned-trainer button")].find(
        (node) => node.textContent?.trim() === "Опубликовать",
      );
      return !!button && Object.keys(button).some((key) => key.startsWith("__reactProps") || key.startsWith("__reactFiber"));
    });
    await publish.click();
    await expect(page.getByText("Опубликована", { exact: true })).toBeVisible();
    const [live] = await sql<{ status: string }[]>`
      select status from trainer_profiles where slug = ${saved.slug}
    `;
    expect(live?.status).toBe("published");

    await page.context().clearCookies();
    await page.goto("about:blank");
    await page.goto(`/trainers/${saved.slug}`);
    await expect(page.locator(".trainer-name__line", { hasText: given })).toBeVisible();
    const executable = await page.locator("script:not([type='application/ld+json'])").evaluateAll((nodes) =>
      nodes.some((node) => node.textContent?.includes("alert(1)")),
    );
    expect(executable).toBe(false);
    const structured = await page.locator("script[type='application/ld+json']").first().textContent();
    expect(structured).toContain("\\u003c");
    expect(structured?.includes("<script")).toBe(false);
    const publicOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(publicOverflow).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 390, height: 844 });
    const popup = page.waitForEvent("popup");
    await page.locator("a.profile-message-cta").click();
    const guest = await popup;
    guest.on("pageerror", (error) => errors.push(error.message));
    guest.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await guest.waitForURL(/\/auth\/login/);
    await enterPassword(guest, clientEmail, password);
    await guest.waitForURL(/\/account\/messages\//);
    await expect(guest.locator(".direct-thread__who .trainer-name__line").first()).toHaveText(given);
    await sendComposer(guest, message);

    await guest.context().clearCookies();
    await guest.goto("about:blank");
    await signIn(guest, email, password, "/me/messages");
    await guest.locator(".direct-list").getByText(message).click();
    await expect(guest.locator(".direct-thread__who")).toContainText("Гость");
    await expect(guest.locator(".direct-thread__who")).not.toContainText("Тренер:");
    await expect(guest.locator(".direct-thread__trainer")).toHaveCount(0);
    await expect(guest.locator(".direct-log").getByText(message)).toBeVisible();
    const executableThread = await guest.locator("script:not([type='application/ld+json'])").evaluateAll((nodes) =>
      nodes.some((node) => node.textContent?.includes("alert(1)")),
    );
    expect(executableThread).toBe(false);
    expect(errors, errors.join("\n")).toEqual([]);
    expect(dialogs).toEqual([]);
  } finally {
    if (ownerId) {
      await sql`delete from conversations where trainer_profile_id in (select id from trainer_profiles where owner_user_id = ${ownerId})`;
      await sql`delete from trainer_profiles where owner_user_id = ${ownerId}`;
    }
    if (profileId) await sql`delete from catalog_profiles where id = ${profileId}`;
    if (clientId) await sql`delete from users where id = ${clientId}`;
    if (ownerId) await sql`delete from users where id = ${ownerId}`;
    await sql.end();
  }
});

test("a club reply stays coral and the trainer name stays text", async ({ page }) => {
  test.setTimeout(120_000);
  const databaseUrl = scriptEnv().DATABASE_URL;
  expect(databaseUrl, "the dev server database").toBeTruthy();
  const sql = postgres(databaseUrl!, { max: 1 });
  const tag = randomBytes(3).toString("hex");
  const password = `Club-${tag}-Aa1`;
  const email = `club.reply.${tag}@example.com`;
  const clientEmail = `club.reader.${tag}@example.com`;
  const trainerSlug = `etr${tag}`;
  const given = `<script>alert(1)</script> ${"Ёё".repeat(12)}`;
  const family = `Тест${tag}`;
  const message = `Хочу на первую тренировку ${tag}`;
  const reply = `Приходите в четверг в 19:00 ${tag}`;
  const errors: string[] = [];
  const dialogs: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  let ownerId: string | null = null;
  let clientId: string | null = null;

  try {
    const [owner] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${email}, ${passwordHash(password)}, now(), now(), 'Клуб', 'Ответ', 'active')
      returning id
    `;
    ownerId = owner.id;
    await sql`insert into user_roles (user_id, role) values (${owner.id}, 'user'), (${owner.id}, 'club')`;
    const [client] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${clientEmail}, ${passwordHash(password)}, now(), now(), 'Гость', 'Ответ', 'active')
      returning id
    `;
    clientId = client.id;
    await sql`insert into user_roles (user_id, role) values (${client.id}, 'user')`;
    const claim = randomBytes(8).toString("hex");
    await sql`
      insert into trainer_profiles (
        slug, instagram_handle, source_url, status, verified, created_source, owner_user_id,
        first_name, last_name, full_name, headline, bio, city, city_slug, claim_token, claim_path
      )
      values (
        ${trainerSlug}, ${trainerSlug}, ${`https://trenio.by/trainers/${trainerSlug}`}, 'published', true, 'branch_created', ${owner.id},
        ${given}, ${family}, ${`${given} ${family}`}, 'Тренер по боксу', 'Ёжик учит боксу спокойно и без спешки',
        'Минск', 'minsk', ${claim}, ${`/hi/${claim}`}
      )
    `;

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/trainers/${trainerSlug}`);
    await expect(page.locator(".trainer-name__line", { hasText: given })).toBeVisible();
    const popup = page.waitForEvent("popup");
    await page.locator("a.profile-message-cta").click();
    const guest = await popup;
    guest.on("pageerror", (error) => errors.push(error.message));
    guest.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await guest.waitForURL(/\/auth\/login/);
    await enterPassword(guest, clientEmail, password);
    await guest.waitForURL(/\/account\/messages\//);
    await expect(guest.locator(".direct-thread__who .trainer-name__line").first()).toHaveText(given);
    await sendComposer(guest, message);

    await guest.context().clearCookies();
    await guest.goto("about:blank");
    await signIn(guest, email, password, "/me/messages");
    await guest.locator(".direct-list").getByText(message).click();
    await expect(guest.locator(".direct-thread__who")).toContainText("Гость");
    await expect(guest.locator(".direct-thread__who")).not.toContainText("Тренер:");
    await expect(guest.locator(".direct-thread__trainer")).toHaveCount(0);
    await sendComposer(guest, reply);
    const clubBubble = guest.locator(".direct-bubble.is-trainer.is-mine", { hasText: reply });
    await expect(clubBubble).toHaveCSS("background-color", "rgb(253, 232, 230)");

    await guest.context().clearCookies();
    await guest.goto("about:blank");
    await signIn(guest, clientEmail, password, "/account/messages");
    await guest.locator(".direct-list").getByText(reply).click();
    await expect(guest.locator(".direct-thread__who .trainer-name__line").first()).toHaveText(given);
    const own = guest.locator(".direct-bubble.is-user.is-mine", { hasText: message });
    const answer = guest.locator(".direct-bubble.is-trainer", { hasText: reply });
    await expect(own).toHaveCSS("background-color", "rgb(215, 244, 241)");
    await expect(answer).not.toHaveClass(/is-mine/);
    await expect(answer).toHaveCSS("background-color", "rgb(253, 232, 230)");
    const executable = await guest.locator("script:not([type='application/ld+json'])").evaluateAll((nodes) =>
      nodes.some((node) => node.textContent?.includes("alert(1)")),
    );
    expect(executable).toBe(false);
    const overflow = await guest.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors, errors.join("\n")).toEqual([]);
    expect(dialogs).toEqual([]);
  } finally {
    if (ownerId) {
      await sql`delete from conversations where trainer_profile_id in (select id from trainer_profiles where owner_user_id = ${ownerId})`;
      await sql`delete from trainer_profiles where owner_user_id = ${ownerId}`;
    }
    if (clientId) await sql`delete from users where id = ${clientId}`;
    if (ownerId) await sql`delete from users where id = ${ownerId}`;
    await sql.end();
  }
});
