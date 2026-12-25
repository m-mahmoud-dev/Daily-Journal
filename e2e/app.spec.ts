import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

const PASS = "a long test passphrase";

async function create(page: Page, url = "/") {
  await page.goto(url);
  await page.getByLabel("Passphrase", { exact: true }).fill(PASS);
  await page.getByLabel("Repeat passphrase").fill(PASS);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create journal" }).click();
  await expect(page.getByLabel("Entry", { exact: true })).toBeVisible();
}
async function unlock(page: Page, pass = PASS) {
  await page.getByLabel("Passphrase", { exact: true }).fill(pass);
  await page.getByRole("button", { name: "Unlock" }).click();
}
const body = (page: Page) => page.getByLabel("Entry", { exact: true });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

test("writes, encrypts, locks, unlocks and searches", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.url() + (r.postData() ?? "")));

  await create(page);
  await body(page).fill("Walked by the harbour");
  await page.getByRole("button", { name: "Good" }).click();
  await page.getByLabel("Tags").fill("sea, #Walk");
  await saved(page);

  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("daily-journal");
        open.onsuccess = () => {
          const all = open.result.transaction("entries").objectStore("entries").getAll();
          all.onsuccess = () => (open.result.close(), resolve(JSON.stringify(all.result)));
        };
      }),
  );
  expect(stored).toContain('"data"');
  expect(stored).not.toContain("harbour");
  expect(sent.join()).not.toContain("harbour");

  // Typing and locking at once must not lose the last words.
  await body(page).fill("Walked by the harbour at dusk");
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(page.getByText("Your journal is locked")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("harbour");
  await unlock(page, "not the passphrase");
  await expect(page.getByText("does not open this journal")).toBeVisible();
  await unlock(page);
  await expect(body(page)).toHaveValue("Walked by the harbour at dusk");
  await expect(page.getByLabel("Tags")).toHaveValue("sea, walk");

  await page.getByLabel("Search entries").fill("#sea");
  await expect(page.locator(".side .entries li")).toHaveCount(1);
  await page.getByLabel("Search entries").fill("mountain");
  await expect(page.getByText("No entries match.")).toBeVisible();

  await page.getByRole("button", { name: "Delete entry" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No entry open")).toBeVisible();
  await page.reload();
  await unlock(page);
  await expect(body(page)).toHaveValue("");
  expect(errors).toEqual([]);
});

test("backs up, deletes, restores, and changes the passphrase", async ({ page }) => {
  await create(page);
  await body(page).fill("Keep this");
  await page.getByRole("button", { name: "Settings" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save encrypted backup" }).click();
  const file = await (await downloading).path();
  expect(await readFile(file, "utf8")).not.toContain("Keep this");

  await page.getByLabel("Type delete to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete all entries" }).click();
  await page.getByRole("button", { name: "I have a backup file" }).click();
  const restore = async (pass: string) => {
    await page.getByLabel("Backup file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: await readFile(file) });
    await page.getByLabel("Passphrase", { exact: true }).fill(pass);
    await page.getByRole("button", { name: "Restore journal" }).click();
  };
  await restore("wrong passphrase");
  await expect(page.getByText("does not open this journal")).toBeVisible();
  await restore(PASS);
  await expect(body(page)).toHaveValue("Keep this");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Current passphrase").fill(PASS);
  await page.getByLabel("New passphrase", { exact: true }).fill("another passphrase");
  await page.getByLabel("Repeat new passphrase").fill("another passphrase");
  await page.getByRole("button", { name: "Change passphrase" }).click();
  await expect(page.getByText("Passphrase changed.")).toBeVisible();
  await page.reload();
  await unlock(page, "another passphrase");
  await expect(body(page)).toHaveValue("Keep this");
});

test("shows edits made in another tab", async ({ page, context }) => {
  await create(page);
  const other = await context.newPage();
  await other.goto("/");
  await unlock(other);
  await body(page).fill("From the first tab");
  await expect(other.locator(".side .entries")).toContainText("From the first tab");
});

test("locks after a quiet spell", async ({ page }) => {
  await page.clock.install();
  await create(page);
  await body(page).fill("Left open");
  await saved(page);
  await page.clock.fastForward("06:00");
  await expect(page.getByText("Your journal is locked")).toBeVisible();
});

test("sells premium and opens its features", async ({ page }) => {
  await create(page);
  await body(page).fill("A good day");
  await page.getByRole("button", { name: "Great" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Insights" }).click();
  await expect(page.locator(".chart")).toHaveCount(0);
  await page.getByRole("button", { name: "See premium" }).click();
  await page.getByRole("button", { name: "Get premium, test price" }).click();
  await expect(page.getByText("Premium is on. Thank you.")).toBeVisible();
  await expect(page).toHaveURL("/");
  await unlock(page);
  await page.getByLabel("Guided page").selectOption("Evening review");
  await expect(body(page)).toHaveValue(/A good day\n\nWhat happened today/);
  await page.getByRole("button", { name: "Insights" }).click();
  await page.locator(".chart svg").hover();
  await expect(page.locator(".tip")).toContainText("Great");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Manage or cancel plan" }).click();
  await expect(page).toHaveURL(/portal/);
});

test("ends premium when the plan is cancelled, and keeps the journal", async ({ page }) => {
  await page.clock.install();
  await page.goto("/?checkout=cs_ending");
  await expect(page.getByText("Premium is on. Thank you.")).toBeVisible();
  await page.clock.fastForward("48:00:00");
  await page.reload();
  await expect(page.getByText("Your premium plan has ended.")).toBeVisible();
});

test("gives no licence without a paid plan for this app", async ({ request }) => {
  for (const data of [{ checkout: "cs_open" }, { checkout: "cs_other" }, { checkout: "../customers" }, { token: "a.b" }, {}]) {
    expect((await request.post("/api/license", { data })).status()).toBe(402);
  }
});

test("looks right", async ({ page }) => {
  test.skip(!process.env.SHOTS, "Set SHOTS to a folder to save screenshots");
  const shot = (name: string) => page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  await page.goto("/?checkout=cs_paid");
  await expect(page.getByText("Premium is on. Thank you.")).toBeVisible();
  await shot("gate");
  await create(page);
  const now = new Date();
  const moods = ["Okay", "Good", "Great", "Low", "Good", "Okay"];
  for (const [i, back] of [12, 11, 10, 7, 6, 0].entries()) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
    await page.getByRole("button", { name: "New entry" }).click();
    await page.getByLabel("Title").fill(["Rain all day", "Back to the garden", "Dinner with Sara", "Tired", "Long walk", "A slow morning"][i]);
    await body(page).fill("Woke before the alarm and made coffee.\n\nThe street was quiet for once, and I finished the chapter I have been putting off.");
    await page.getByRole("button", { name: moods[i] }).click();
    await page.getByLabel("Entry date").fill(d.toLocaleDateString("sv"));
  }
  await saved(page);
  await shot("journal");
  await page.getByRole("button", { name: "Insights" }).click();
  await page.locator(".chart svg").hover();
  await shot("insights");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("insights-dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("insights-phone");
  await page.getByRole("button", { name: "Journal" }).click();
  await shot("journal-phone");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.screenshot({ path: `${process.env.SHOTS}/settings.png`, fullPage: true });
});
