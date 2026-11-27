import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { validateCmsEntry } from "../lib/cms/schemas";

const emptyContent = { schemaVersion: 2, blogPosts: [], events: [], publications: [], reports: [], pressCoverage: [], members: [] };

test("report about text saves separately in both admin editors", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const cookie = createHmac("sha256", "local-regression-secret").update("dcc-cms-authenticated").digest("hex");
  await page.context().addCookies([{ name: "dcc_cms_session", value: cookie, domain: "127.0.0.1", path: "/" }]);
  await page.route("**/api/cms/users", route => route.fulfill({ json: { users: [], currentUserRole: "superadmin" } }));
  await page.route("**/api/cms/content", async route => {
    if (route.request().method() === "GET") return route.fulfill({ json: emptyContent });
    const payload = route.request().postDataJSON();
    expect(payload.collection).toBe("reports");
    const item = { ...payload.item, id: "test-report", version: 1, publishState: "draft", createdAt: "2026-11-27T00:00:00.000Z", updatedAt: "2026-11-27T00:00:00.000Z" };
    const result = validateCmsEntry("reports", item, "draft", []);
    expect(result.fieldErrors).toEqual({});
    expect(result.entry).toMatchObject({ description: "Hero subheading", body: "<p>Independent report details.</p>", aboutHeading: "About this project", aboutEyebrow: "From our team" });
    await route.fulfill({ status: 201, json: { content: { ...emptyContent, reports: [result.entry] } } });
  });
  await page.goto("/admin");
  await page.getByRole("navigation").getByRole("button", { name: /Reports/ }).click();
  await page.getByRole("button", { name: "New report" }).click();
  await page.getByLabel("Subheading", { exact: true }).fill("Hero subheading");
  await page.getByLabel("About this report", { exact: true }).fill("Independent report details.");
  await page.getByLabel("About section heading", { exact: true }).fill("About this project");
  await page.getByLabel("About section eyebrow", { exact: true }).fill("From our team");
  await page.getByRole("region", { name: "Report about section" }).screenshot({ path: testInfo.outputPath("about-desktop.png") });
  await page.getByRole("button", { name: "Form", exact: true }).click();
  await expect(page.getByLabel(/^About section heading/)).toHaveValue("About this project");
  await expect(page.getByLabel(/^About section eyebrow/)).toHaveValue("From our team");
  await expect(page.getByLabel(/^About this report/)).toHaveValue("<p>Independent report details.</p>");
  await expect(page.getByLabel(/^Subheading/)).toHaveValue("Hero subheading");
  const saved = page.waitForResponse(response => response.url().endsWith("/api/cms/content") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await saved;
  await page.getByRole("button", { name: "Live Visual", exact: true }).click();
  await expect(page.getByLabel("About this report", { exact: true })).toHaveText("Independent report details.");
  await expect(page.getByLabel("Subheading", { exact: true })).toHaveValue("Hero subheading");
  await expect(page.getByLabel("About section heading", { exact: true })).toHaveValue("About this project");
  await expect(page.getByLabel("About section eyebrow", { exact: true })).toHaveValue("From our team");
  await page.setViewportSize({ width: 390, height: 844 });
  const about = page.getByRole("region", { name: "Report about section" });
  await about.screenshot({ path: testInfo.outputPath("about-mobile.png") });
  expect(await about.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});

for (const scenario of [
  { name: "separate about content", contentKind: "report", body: "<p>Independent report details.</p>", visible: true },
  { name: "custom project heading", contentKind: "report", body: "<p>Independent report details.</p>", aboutHeading: "About this project", aboutEyebrow: "From our team", visible: true },
  { name: "legacy report without about content", contentKind: "report", body: undefined, visible: false },
  { name: "empty about content", contentKind: "report", body: "  ", visible: false },
  { name: "legacy press coverage without a body", contentKind: "press", body: undefined, description: undefined, visible: false },
  { name: "press coverage with independent details", contentKind: "press", body: "<p>Independent coverage details.</p>", aboutHeading: "What the article covers", visible: true },
]) {
  test(`detail rendering: ${scenario.name}`, async ({ page }) => {
    const path = scenario.contentKind === "press" ? "/press/test" : "/reports/test";
    await page.route(`**${path}`, route => route.fulfill({ contentType: "text/html", body: readFileSync("legacy-html/content-detail.html", "utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "") }));
    await page.goto(path);
    await page.addStyleTag({ path: "public/publications.css" });
    await page.addScriptTag({ content: `const dccContentItems = ${JSON.stringify([{ slug: "test", title: "Test report", publication: "Example", description: "Hero subheading", ...scenario }])};` });
    await page.addScriptTag({ path: "public/content-detail.js" });
    await expect(page.locator("#content-detail-description")).toHaveText("description" in scenario ? "Example featured the Digital Commerce Coalition in this article." : "Hero subheading");
    if (scenario.visible) {
      await expect(page.locator("#content-detail-about")).toBeVisible();
      await expect(page.locator("#content-detail-about-title")).toHaveText(scenario.aboutHeading ?? (scenario.contentKind === "press" ? "Coverage details" : "About this report"));
      await expect(page.locator("#content-detail-about-eyebrow")).toHaveText(scenario.aboutEyebrow ?? "From the Coalition");
      await expect(page.locator("#content-detail-body")).toHaveText(scenario.contentKind === "press" ? "Independent coverage details." : "Independent report details.");
    } else {
      await expect(page.locator("#content-detail-about")).toBeHidden();
      await expect(page.locator("#content-detail-body")).toBeEmpty();
    }
  });
}
