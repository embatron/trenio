import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "./fixtures";

import { scriptEnv } from "./app-db";

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));

type Fixture = { token: string; postId: string; sessionId: string };

async function openFixture(): Promise<Fixture> {
  const { stdout } = await execFileAsync(
    process.execPath,
    ["--env-file=.env", "node_modules/tsx/dist/cli.mjs", "e2e/blog-session.ts", "open"],
    { cwd: root, timeout: 20_000, env: scriptEnv() },
  );
  return JSON.parse(stdout.slice(stdout.indexOf("{"))) as Fixture;
}

async function closeFixture(fixture: Fixture | null) {
  if (!fixture) return;
  await execFileAsync(
    process.execPath,
    [
      "--env-file=.env",
      "node_modules/tsx/dist/cli.mjs",
      "e2e/blog-session.ts",
      "close",
      fixture.postId,
      fixture.sessionId,
    ],
    { cwd: root, timeout: 20_000, env: scriptEnv() },
  );
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    errors.push(`dialog:${dialog.message()}`);
    void dialog.dismiss();
  });
  (page as { __pageErrors?: string[] }).__pageErrors = errors;
});

function pageErrors(page: Page) {
  return (page as { __pageErrors?: string[] }).__pageErrors ?? [];
}

test("absurd public blog urls do not run a script and do not scroll sideways", async ({ page }) => {
  const widths = [320, 390, 768, 1024];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/blog");
    await expect(page.getByRole("heading", { name: "Блог тренеров" })).toBeVisible();
    await noHorizontalScroll(page);
    await page.goto("/blog/not-a-sport");
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();
    await noHorizontalScroll(page);
    await page.goto("/blog/boks/%3Cscript%3Ealert(1)%3C/script%3E");
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();
    await page.goto("/blog/author/..%2F..%2Fetc");
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();
    await page.goto(`/blog/boks/${"a".repeat(80)}`);
    await expect(page.getByText("Мяч ушёл за линию")).toBeVisible();
  }
  expect(pageErrors(page)).toEqual([]);
});

test("catalog pages do not scroll sideways", async ({ page }) => {
  const paths = [
    "/",
    "/categories",
    "/categories/fitnes",
    "/categories/fitnes/personalnyj",
    "/clubs",
    "/search",
    "/auth/login",
    "/privacy",
  ];
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of paths) {
      await page.goto(path);
      await noHorizontalScroll(page);
    }
    await page.goto("/");
    const trainer = page.locator('a[href^="/trainers/"]').first();
    if ((await trainer.count()) > 0) {
      await trainer.click();
      await noHorizontalScroll(page);
    }
    if (width < 768) {
      const display = await page
        .locator(".site-header__search")
        .evaluate((node) => getComputedStyle(node).display);
      expect(display).toBe("none");
    }
  }
  expect(pageErrors(page)).toEqual([]);
});

test("the blog shell stays installable", async ({ page }) => {
  await page.goto("/blog");
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f04b50");
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(viewport).toContain("viewport-fit=cover");
  const href = await manifest.getAttribute("href");
  expect(href).toBeTruthy();
  const body = await page.evaluate(async (path) => {
    const response = await fetch(path!);
    return response.json() as Promise<{ display?: string; icons?: Array<{ sizes?: string }> }>;
  }, href);
  expect(body.display).toBe("standalone");
  const sizes = (body.icons ?? []).map((icon) => icon.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
});

test("a draft rejects a script, a foreign video, and a javascript link", async ({ page }) => {
  let fixture: Fixture | null = null;
  try {
    fixture = await openFixture();
    await page.context().addCookies([
      {
        name: "trenio_session",
        value: fixture.token,
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
      },
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/me/blog/${fixture.postId}`);
    const title = page.getByPlaceholder("О чём статья");
    await title.waitFor();
    await page.waitForFunction(() => {
      const input = document.querySelector(".blog-editor__title");
      return (
        !!input &&
        Object.keys(input).some(
          (key) => key.startsWith("__reactFiber") || key.startsWith("__reactProps"),
        )
      );
    });
    await title.fill("<script>alert(1)</script>");
    await expect(title).toHaveValue("<script>alert(1)</script>");
    await page.getByRole("button", { name: "Ссылка" }).click();
    await page.getByLabel("Адрес ссылки").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Вставить ссылку" }).click();
    await expect(page.getByText("Ссылка должна начинаться с https://")).toBeVisible();
    await page.getByRole("button", { name: "YouTube" }).click();
    await page
      .getByPlaceholder("Ссылка на ролик YouTube")
      .fill("https://evil.example/watch?v=dQw4w9WgXcQ");
    await page.getByRole("button", { name: "Вставить" }).click();
    await expect(page.getByText("Нужна ссылка на ролик YouTube.")).toBeVisible();
    await page.getByRole("button", { name: "На всю страницу" }).click();
    await expect(page.locator(".blog-editor.is-page")).toBeVisible();
    await noHorizontalScroll(page);
    await page.keyboard.press("Escape");
    await page.goto("/blog");
    await expect(page.getByText("Проверка абсурда")).toHaveCount(0);
    expect(pageErrors(page)).toEqual([]);
  } finally {
    await closeFixture(fixture);
  }
});
