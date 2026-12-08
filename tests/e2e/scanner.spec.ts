import { expect, test } from "@playwright/test";
import QRCode from "qrcode";
import { hasSecrets, hunt, resetT00, T00_PASSWORD, tokens } from "./helpers";

// The in-app scanner: a page can't launch the phone's camera app, so the team screens open the
// camera inside the page. Chromium's fake camera proves the stream starts; a real QR image fed
// through "Take a photo instead" proves decoding and the jump to the checkpoint.
test.skip(!hasSecrets, "needs .env.local + content/hunt.json");
test.use({
  reducedMotion: "reduce",
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("scan button opens the in-app camera and a checkpoint QR unlocks CP-01", async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "pixel7", "one phone is enough");
  await resetT00();
  const tok = await tokens();
  const first = hunt().checkpoints[0]!.questions[0]!;

  await page.goto("/play");
  await page.getByLabel("Team ID").fill("T00");
  await page.getByLabel("Password", { exact: true }).fill(T00_PASSWORD);
  await page.getByRole("button", { name: /unlock checkpoint|log in/i }).click();

  // a QR that isn't a hunt card is rejected politely
  await page.getByRole("button", { name: /Scan the CP—01 QR/ }).click();
  const dialog = page.getByRole("dialog", { name: /Scan the CP—01 card/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Point at the QR card at the registration desk.")).toBeVisible();
  const junk = await QRCode.toBuffer("https://example.com/menu", { width: 480, margin: 4 });
  await dialog.locator('input[type="file"]').setInputFiles({ name: "junk.png", mimeType: "image/png", buffer: junk });
  await expect(page.getByText(/That QR isn't a hunt checkpoint card/)).toBeVisible();
  await expect(dialog).toBeHidden();

  // the real CP-01 card
  await page.getByRole("button", { name: /Scan the CP—01 QR/ }).click();
  const card = await QRCode.toBuffer(`${baseURL}/s/${tok["CP-01"]}`, { width: 480, margin: 4 });
  await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name: "cp01.png", mimeType: "image/png", buffer: card });
  await expect(page).toHaveURL(new RegExp(`/s/${tok["CP-01"]}$`));
  await expect(page.getByText(first.prompt)).toBeVisible();

  await resetT00();
});
