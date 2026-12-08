import { expect, test, type Page } from "@playwright/test";

// The START countdown lives on the team phones (not the admin panel). Starting the real event
// would disturb a live hunt, so these tests feed the phone the exact server views instead:
// "starts in N s" → countdown → "the hunt is live — scan the first QR" → in-app scanner.
test.use({
  reducedMotion: "reduce",
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const header = (startedAt: string | null, score = 0) => ({
  id: "T00",
  name: "Launch test",
  cleared: 0,
  current: 1,
  total: 8,
  startedAt,
  serverNow: new Date().toISOString(),
  rehearsal: false,
  wallet: 0,
  score,
});

async function serve(page: Page, view: () => unknown) {
  await page.route("**/api/team/state", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, view: view() }) }),
  );
}

test("START: logged-in phone counts down, then says scan the first QR and opens the scanner", async ({ page }, info) => {
  test.skip(info.project.name !== "pixel7", "one phone is enough");
  const startsAt = new Date(Date.now() + 6000).toISOString();
  await serve(page, () =>
    Date.now() < new Date(startsAt).getTime()
      ? { kind: "gate", gate: "NOT_STARTED", header: header(startsAt), startsAt }
      : { kind: "start", header: header(startsAt), banner: null },
  );
  await page.goto("/play");
  await expect(page.getByText("The hunt goes live in")).toBeVisible();
  await expect(page.getByRole("alertdialog", { name: /The hunt starts in \d+ seconds/ })).toBeVisible();
  // the header shows the score from the first screen
  await expect(page.getByLabel("Score 0 points")).toBeVisible();

  const live = page.getByRole("alertdialog", { name: "The hunt is live" });
  await expect(live).toBeVisible({ timeout: 12_000 });
  await expect(live.getByText(/Scan the first QR — CP—01 at the registration desk/)).toBeVisible();
  await live.getByRole("button", { name: /Scan the first QR/ }).click();
  await expect(live).toBeHidden();
  await expect(page.getByRole("dialog", { name: /Scan the CP—01 card/ })).toBeVisible();
});

test("START: a phone that missed the countdown still gets the live screen", async ({ page }, info) => {
  test.skip(info.project.name !== "pixel7", "one phone is enough");
  let calls = 0;
  const startedAt = new Date(Date.now() + 1500).toISOString();
  await serve(page, () =>
    ++calls === 1
      ? { kind: "gate", gate: "NOT_STARTED", header: header(null), startsAt: null }
      : { kind: "start", header: header(startedAt), banner: null },
  );
  await page.goto("/play");
  await expect(page.getByText("Not started")).toBeVisible();
  const live = page.getByRole("alertdialog", { name: "The hunt is live" });
  await expect(live).toBeVisible({ timeout: 10_000 });
  await expect(live.getByRole("button", { name: /Scan the first QR/ })).toBeVisible();
});
