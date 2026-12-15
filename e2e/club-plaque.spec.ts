import { expect, test } from "./fixtures";

const CLUB = "/clubs/bronxgym-minsk-c858ba9e";
const WIDTHS = [320, 390, 768, 1100, 1280];

function measure(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector(".club-sheet");
    if (!(sheet instanceof HTMLElement)) return null;
    const sheetBox = sheet.getBoundingClientRect();
    const texts = [".club-sheet h1", ".club-location", ".club-hours"].flatMap((selector) => {
      const node = document.querySelector(selector);
      if (!(node instanceof HTMLElement)) return [];
      const box = node.getBoundingClientRect();
      return [{
        selector,
        overflow: node.scrollWidth - node.clientWidth,
        outside: Math.max(sheetBox.left - box.left, box.right - sheetBox.right),
        height: box.height,
      }];
    });
    const icons = [...document.querySelectorAll(".club-place .trainer-contacts__link")].map((node) => {
      const box = node.getBoundingClientRect();
      return {
        left: box.left - sheetBox.left,
        right: sheetBox.right - box.right,
        top: box.top - sheetBox.top,
        bottom: sheetBox.bottom - box.bottom,
        height: box.height,
      };
    });
    const contacts = document.querySelector(".club-place .trainer-contacts");
    const contactHeight = contacts instanceof HTMLElement ? contacts.getBoundingClientRect().height : 0;
    const iconLines = new Set(icons.map((icon) => Math.round(icon.top / 8))).size;
    return {
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sheetWidth: sheetBox.width,
      view: document.documentElement.clientWidth,
      texts,
      icons,
      contactHeight,
      iconLines,
    };
  });
}

async function expectPlaqueFits(page: import("@playwright/test").Page, label: string) {
  const fit = await measure(page);
  expect(fit, label).not.toBeNull();
  expect(fit!.pageOverflow, `${label} page`).toBeLessThanOrEqual(1);
  expect(fit!.sheetWidth, `${label} width`).toBeGreaterThan(0);
  expect(fit!.sheetWidth, `${label} inside view`).toBeLessThanOrEqual(fit!.view + 1);
  expect(fit!.texts.length, `${label} text`).toBeGreaterThanOrEqual(2);
  for (const text of fit!.texts) {
    expect(text.overflow, `${label} ${text.selector}`).toBeLessThanOrEqual(1);
    expect(text.outside, `${label} ${text.selector} edge`).toBeLessThanOrEqual(1);
    expect(text.height, `${label} ${text.selector} height`).toBeGreaterThan(10);
  }
  expect(fit!.icons.length, `${label} icons`).toBeGreaterThan(0);
  for (const icon of fit!.icons) {
    expect(icon.left, `${label} icon left`).toBeGreaterThanOrEqual(-1);
    expect(icon.right, `${label} icon right`).toBeGreaterThanOrEqual(-1);
    expect(icon.top, `${label} icon top`).toBeGreaterThanOrEqual(-1);
    expect(icon.bottom, `${label} icon bottom`).toBeGreaterThanOrEqual(-1);
    expect(icon.height, `${label} icon target`).toBeGreaterThanOrEqual(44);
  }
  const lineBudget = fit!.iconLines * (fit!.icons[0].height - 16);
  expect(fit!.contactHeight, `${label} icon row`).toBeLessThanOrEqual(lineBudget);
}

test("the club plaque fits every width and any length of text", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(CLUB);
  await expect(page.locator(".club-sheet h1")).toBeVisible();

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expectPlaqueFits(page, `real ${width}`);
  }

  // Long text and the empty card are applied to the rendered plaque. Wrapping does not need a second club row.
  await page.evaluate(() => {
    const word = "Й".repeat(90);
    const sentence = Array.from({ length: 8 }, () => "очень длинный адрес клуба на Раковском шоссе").join(", ");
    const title = document.querySelector(".club-sheet h1");
    const place = document.querySelector(".club-location");
    const hours = document.querySelector(".club-hours");
    if (title) title.textContent = `${word} ${sentence}`;
    if (place) place.textContent = `${sentence}, ${word}`;
    if (hours) hours.textContent = `${sentence}. ${word}`;
  });

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expectPlaqueFits(page, `long ${width}`);
  }

  await page.goto(CLUB);
  await expect(page.locator(".club-sheet h1")).toBeVisible();
  await page.evaluate(() => {
    document.querySelector(".club-place")?.remove();
    document.querySelector(".club-meta")?.remove();
  });

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const strip = await page.evaluate(() => {
      const sheet = document.querySelector(".club-sheet");
      const logo = document.querySelector(".club-logo");
      const title = document.querySelector(".club-sheet h1");
      if (!(sheet instanceof HTMLElement) || !(logo instanceof HTMLElement) || !(title instanceof HTMLElement)) return null;
      const sheetBox = sheet.getBoundingClientRect();
      const logoBox = logo.getBoundingClientRect();
      const titleBox = title.getBoundingClientRect();
      const style = getComputedStyle(sheet);
      const pad = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      return {
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        sheetWidth: sheetBox.width,
        view: document.documentElement.clientWidth,
        extra: sheetBox.height - logoBox.height - pad,
        titleInside: titleBox.top >= logoBox.top - 1 && titleBox.bottom <= logoBox.bottom + 1,
        leftovers: document.querySelectorAll(".club-location, .club-hours, .club-place .trainer-contacts__link").length,
      };
    });
    expect(strip, `bare ${width}`).not.toBeNull();
    expect(strip!.pageOverflow, `bare ${width} page`).toBeLessThanOrEqual(1);
    expect(strip!.sheetWidth, `bare ${width} width`).toBeGreaterThan(0);
    expect(strip!.sheetWidth, `bare ${width} inside view`).toBeLessThanOrEqual(strip!.view + 1);
    expect(strip!.leftovers, `bare ${width} leftovers`).toBe(0);
    expect(strip!.extra, `bare ${width} height`).toBeLessThanOrEqual(2);
    expect(strip!.titleInside, `bare ${width} title`).toBe(true);
  }
});
