import { test, expect, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import { validateCmsEntry } from "../lib/cms/schemas";
import { readFileSync } from "node:fs";

async function renderDetail(page: Page, path: string, template: string, data: string, script: string) {
  await page.route(`**${path}`, route => route.fulfill({
    contentType: "text/html",
    body: readFileSync(`legacy-html/${template}.html`, "utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
  }));
  await page.goto(path);
  await page.addScriptTag({ content: data });
  await page.addScriptTag({ path: `public/${script}.js` });
}

test("publication About keeps themes and custom headings, ignores corrupted body values, and hides when empty", async ({ page }) => {
  const publication = { slug: "test", title: "Test publication", description: "Hero summary", bodyHtml: "<p></p>", aboutEyebrow: "Research", aboutHeading: "About the study" };
  for (const [themes, bodyHtml] of [
    [["Consumer trust"], "[object Object]"],
    [["Consumer trust"], "<p>[object Object]</p>"],
    [["Consumer trust"], "<p>Editable about copy.</p>"],
    [[], "<p></p>"],
  ] as const) {
    const script = readFileSync("public/publications-data.js", "utf8");
    await page.route("**/publications/test", route => route.fulfill({
      contentType: "text/html",
      body: readFileSync("legacy-html/publication.html", "utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
    }));
    await page.goto("/publications/test");
    await page.addStyleTag({ path: "public/publications.css" });
    await page.addScriptTag({ content: `const dccPublications = ${JSON.stringify([{ ...publication, bodyHtml, themes }])};\n${script.slice(script.indexOf("const createPublicationCover"))}` });
    await expect(page.locator("#publication-detail-description")).toHaveText("Hero summary");
    const about = page.locator("#publication-about");
    const body = page.locator("#publication-detail-body");
    if (themes.length) {
      await expect(about).toBeVisible();
      await expect(about.getByRole("heading")).toHaveText("About the study");
      await expect(about.getByRole("listitem")).toHaveText("Consumer trust");
      if (bodyHtml.includes("Editable")) {
        await expect(body).toBeVisible();
        await expect(body).toHaveText("Editable about copy.");
      } else {
        await expect(body).toBeHidden();
        await expect(body).toBeEmpty();
      }
    } else {
      await expect(about).toBeHidden();
    }
    await page.unroute("**/publications/test");
  }
});

test("event detail respects cleared headings and hides empty topics", async ({ page }) => {
  const event = { slug: "test", title: "Test event", summary: "Event summary", bodyHtml: "<p>Event details</p>", aboutHeading: "", aboutEyebrow: "", topics: [] };
  await renderDetail(page, "/events/test", "event", `const dccEvents = ${JSON.stringify({ upcoming: [event], past: [] })};`, "event-detail");
  await expect(page.locator("#event-detail-summary")).toHaveText("Event summary");
  await expect(page.locator("#event-detail-about-heading")).toBeEmpty();
  await expect(page.locator("#event-detail-about-eyebrow")).toBeEmpty();
  await expect(page.locator("#event-detail-description")).toHaveText("Event details");
  await expect(page.locator(".event-topics")).toBeHidden();
});

for (const [collection, navLabel, newLabel, bodyLabel] of [
  ["pressCoverage", "Press", "New press item", "Coverage details"],
  ["publications", "Publications", "New publication", "Publication details"],
] as const) {
  test(`${navLabel} About content saves from Live Visual`, async ({ page }) => {
    const cookie = createHmac("sha256", "local-regression-secret").update("dcc-cms-authenticated").digest("hex");
    await page.context().addCookies([{ name: "dcc_cms_session", value: cookie, domain: "127.0.0.1", path: "/" }]);
    await page.route("**/api/cms/content", async route => {
      const content = { schemaVersion: 2, blogPosts: [], events: [], publications: [], reports: [], pressCoverage: [], members: [] };
      if (route.request().method() === "GET") return route.fulfill({ json: content });
      const payload = route.request().postDataJSON();
      expect(payload.collection).toBe(collection);
      const now = new Date().toISOString();
      const result = validateCmsEntry(collection, { ...payload.item, id: "test", version: 1, createdAt: now, updatedAt: now }, "draft", []);
      expect(result.fieldErrors).toEqual({});
      expect(result.entry).toMatchObject({ aboutHeading: "Behind the story", body: "<p>Details from the visual editor.</p>" });
      if (collection === "publications") expect(result.entry).toMatchObject({ themes: [] });
      if (collection === "pressCoverage") expect(result.entry).toMatchObject({ description: "A separate summary" });
      await route.fulfill({ status: 201, json: { content: { ...content, [collection]: [result.entry] } } });
    });
    await page.goto("/admin");
    await page.getByRole("navigation").getByRole("button", { name: new RegExp(navLabel) }).click();
    await page.getByRole("button", { name: newLabel }).click();
    await page.getByLabel("About section heading", { exact: true }).fill("Behind the story");
    await page.getByRole("textbox", { name: bodyLabel, exact: true }).fill("Details from the visual editor.");
    if (collection === "pressCoverage") {
      await page.getByRole("textbox", { name: "Summary", exact: true }).fill("A separate summary");
    }
    const saved = page.waitForResponse(response => response.url().endsWith("/api/cms/content") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    expect((await saved).status()).toBe(201);
  });
}
