import { randomBytes, scryptSync } from "node:crypto";

import postgres from "postgres";

import { scriptEnv } from "./app-db";
import { expect, test, type Page } from "./fixtures";

async function clickHydrated(page: Page, clubName: string, label: string) {
  const button = page.locator("tr", { hasText: clubName }).getByRole("button", { name: label });
  await button.waitFor();
  await page.waitForFunction(
    ({ clubName, label }) => {
      const row = [...document.querySelectorAll("tr")].find((node) => node.textContent?.includes(clubName));
      const control = [...(row?.querySelectorAll("button") ?? [])].find((node) => node.textContent?.trim() === label);
      return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps") || key.startsWith("__reactFiber"));
    },
    { clubName, label },
  );
  await button.click();
}

async function signIn(page: Page, email: string, password: string, redirect: string) {
  await page.context().clearCookies();
  await page.goto("about:blank");
  await page.goto(`/auth/login?redirect=${encodeURIComponent(redirect)}`);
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

function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

test("club editor, trainer search, and admin stay safe with hostile text", async ({ page }) => {
  test.setTimeout(90_000);
  const databaseUrl = scriptEnv().DATABASE_URL;
  expect(databaseUrl, "the dev server database").toBeTruthy();
  const sql = postgres(databaseUrl!, { max: 1 });
  const tag = randomBytes(3).toString("hex");
  const password = `Club-${tag}-Aa1`;
  const email = `club.edit.${tag}@example.com`;
  const slug = `e2e-club-${tag}`;
  const errors: string[] = [];
  const dialogs: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  let profileId: string | null = null;
  let ownerId: string | null = null;

  try {
    const [owner] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${email}, ${passwordHash(password)}, now(), now(), 'Клуб', 'Тест', 'active')
      returning id
    `;
    ownerId = owner.id;
    await sql`insert into user_roles (user_id, role) values (${owner.id}, 'user')`;
    await sql`insert into user_roles (user_id, role) values (${owner.id}, 'club')`;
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
        'Тест',
        ${JSON.stringify([{ slug: "boks", parentSlug: "edinoborstva", label: "Бокс" }])}::jsonb
      )
    `;
    await sql`
      insert into club_memberships (profile_id, user_id, role, status)
      values (${profile.id}, ${owner.id}, 'owner', 'active')
    `;

    await page.goto(`/auth/login?redirect=${encodeURIComponent(`/me/clubs/${slug}`)}`);
    const mail = page.getByPlaceholder("you@example.com");
    await mail.waitFor();
    await page.waitForFunction(() => {
      const input = document.querySelector('input[placeholder="you@example.com"]');
      return !!input && Object.keys(input).some((key) => key.startsWith("__reactFiber") || key.startsWith("__reactProps"));
    });
    await mail.pressSequentially(email);
    await page.getByPlaceholder("Введите пароль").pressSequentially(password);
    await page.locator("form.auth-form").getByRole("button", { name: "Войти" }).click();
    await page.waitForURL(`**/me/clubs/${slug}`);

    const hostile = `<script>alert(1)</script> ${"Ёё".repeat(40)} & <img src=x onerror=alert(1)>`;
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const name = page.getByRole("textbox", { name: "Название" }).first();
      await name.fill(hostile);
      await page.getByLabel("О клубе").fill(hostile);
      const form = page.locator("form.cabinet-form");
      await form.locator('input[placeholder="https://"]').fill("javascript:alert(1)");
      await form.locator('input[placeholder="@имя или https://t.me/…"]').fill("<script>alert(1)</script>");
      await form.locator('input[placeholder="club@example.com"]').fill("не почта");
      await expect(form.locator('input[placeholder="https://"]')).toHaveValue("javascript:alert(1)");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `editor ${width}`).toBeLessThanOrEqual(1);
      expect(await page.locator("script", { hasText: "alert(1)" }).count()).toBe(0);
    }

    await page.getByRole("button", { name: "Добавить акцию" }).click();
    const promoTitle = page.locator("input[maxlength='80']").last();
    await promoTitle.fill(hostile);
    await expect(promoTitle).toHaveValue(hostile.slice(0, 80));
    await page.getByRole("button", { name: "Добавить абонемент" }).click();
    await page.locator("input[maxlength='40']").last().fill(hostile);
    await expect(page.locator("input[maxlength='40']").last()).toHaveValue(hostile.slice(0, 40));

    const trainers = page.locator(".club-trainer-edit");
    await trainers.getByLabel("Найти тренера").fill(`<script>alert(1)</script>${"я".repeat(80)}`);
    await trainers.getByRole("button", { name: "Найти" }).click();
    await expect(trainers.getByText("Слишком длинный запрос.")).toBeVisible();
    await trainers.getByLabel("Найти тренера").fill("zzznone");
    await trainers.getByRole("button", { name: "Найти" }).click();
    await expect(trainers.getByText("Никого не нашли")).toBeVisible();

    const form = page.locator("form.cabinet-form");
    await form.locator('input[placeholder="https://"]').fill("javascript:alert(1)");
    await form.locator('input[placeholder="@имя или https://t.me/…"]').fill("<script>alert(1)</script>");
    await form.locator('input[placeholder="club@example.com"]').fill("не почта");
    await form.getByRole("button", { name: "Сохранить изменения" }).click();
    await expect(page.getByRole("alert")).toContainText("Ссылка должна начинаться с https://");
    const [saved] = await sql<{ name: string }[]>`
      select name from club_branches where profile_id = ${profileId}
    `;
    expect(saved?.name).toBe("Тест");

    await page.goto("/admin/clubs");
    await expect(page).toHaveURL(/\/me(?:\/|$|\?)/);
    expect(errors, errors.join("\n")).toEqual([]);
    expect(dialogs).toEqual([]);
  } finally {
    if (profileId) await sql`delete from catalog_profiles where id = ${profileId}`;
    if (ownerId) await sql`delete from users where id = ${ownerId}`;
    await sql.end();
  }
});

test("staff publishes and declines a club the owner cannot publish", async ({ page }) => {
  test.setTimeout(120_000);
  const databaseUrl = scriptEnv().DATABASE_URL;
  expect(databaseUrl, "the dev server database").toBeTruthy();
  const sql = postgres(databaseUrl!, { max: 1 });
  const tag = randomBytes(3).toString("hex");
  const ownerPassword = `Club-${tag}-Aa1`;
  const staffPassword = `Staff-${tag}-Aa1`;
  const ownerEmail = `club.owner.${tag}@example.com`;
  const staffEmail = `club.staff.${tag}@example.com`;
  const slug = `e2e-club-${tag}`;
  const name = `Студия ${tag}`;
  let profileId: string | null = null;
  let ownerId: string | null = null;
  let staffId: string | null = null;

  try {
    const [owner] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${ownerEmail}, ${passwordHash(ownerPassword)}, now(), now(), 'Клуб', 'Тест', 'active')
      returning id
    `;
    ownerId = owner.id;
    await sql`insert into user_roles (user_id, role) values (${owner.id}, 'user'), (${owner.id}, 'club')`;
    const [staff] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, password_set_at, email_verified_at, first_name, last_name, status)
      values (${staffEmail}, ${passwordHash(staffPassword)}, now(), now(), 'Сотрудник', 'Тест', 'active')
      returning id
    `;
    staffId = staff.id;
    await sql`insert into user_roles (user_id, role) values (${staff.id}, 'user'), (${staff.id}, 'admin')`;
    const [profile] = await sql<{ id: string }[]>`
      insert into catalog_profiles (kind, slug, status, city, city_slug)
      values ('club_branch', ${slug}, 'draft', 'Минск', 'minsk')
      returning id
    `;
    profileId = profile.id;
    await sql`
      insert into club_branches (profile_id, name, type, address, sports)
      values (
        ${profile.id},
        ${name},
        'studio',
        'ул. Тестовая, 1',
        ${JSON.stringify([{ slug: "boks", parentSlug: "edinoborstva", label: "Бокс" }])}::jsonb
      )
    `;
    await sql`
      insert into club_memberships (profile_id, user_id, role, status)
      values (${profile.id}, ${owner.id}, 'owner', 'active')
    `;
    await sql`
      insert into contact_points (profile_id, kind, value, purpose, visibility)
      values (${profile.id}, 'website', 'https://e2e.example', 'public', 'public')
    `;

    await signIn(page, ownerEmail, ownerPassword, `/me/clubs/${slug}`);
    await page.waitForURL(`**/me/clubs/${slug}`);
    const publish = page.getByRole("button", { name: "Опубликовать" });
    await expect(publish).toBeDisabled();
    const [draft] = await sql<{ status: string }[]>`
      select status from catalog_profiles where id = ${profileId}
    `;
    expect(draft?.status).toBe("draft");

    await page.context().clearCookies();
    await page.goto("about:blank");
    await page.goto(`/clubs/${slug}`);
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page, staffEmail, staffPassword, "/admin/clubs");
    await page.waitForURL("**/admin/clubs");
    const row = page.locator("tr", { hasText: name });
    await clickHydrated(page, name, "Опубликовать");
    await expect(row.getByText("Опубликован")).toBeVisible();

    await page.context().clearCookies();
    await page.goto("about:blank");
    await page.goto(`/clubs/${slug}`);
    await expect(page.getByRole("heading", { name })).toBeVisible();

    await signIn(page, staffEmail, staffPassword, "/admin/clubs");
    await page.waitForURL("**/admin/clubs");
    const published = page.locator("tr", { hasText: name });
    await clickHydrated(page, name, "Отклонить");
    await expect(published.getByText("Отклонён")).toBeVisible();

    await page.context().clearCookies();
    await page.goto("about:blank");
    await page.goto(`/clubs/${slug}`);
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();

    await signIn(page, ownerEmail, ownerPassword, `/me/clubs/${slug}`);
    await page.waitForURL(`**/me/clubs/${slug}`);
    await expect(page.getByText("Клуб отклонён. Вернуть его может сотрудник.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Опубликовать" })).toHaveCount(0);
    const [declined] = await sql<{ status: string }[]>`
      select status from catalog_profiles where id = ${profileId}
    `;
    expect(declined?.status).toBe("declined");
  } finally {
    if (profileId) await sql`delete from catalog_profiles where id = ${profileId}`;
    if (ownerId) await sql`delete from users where id = ${ownerId}`;
    if (staffId) await sql`delete from users where id = ${staffId}`;
    await sql.end();
  }
});
