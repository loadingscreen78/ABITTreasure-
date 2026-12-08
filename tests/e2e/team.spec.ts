import { expect, test } from "@playwright/test";
import { ageAttempts, answerFor, gameSettings, hasSecrets, hunt, resetT00, secretWord, shot, T00_PASSWORD, tokens } from "./helpers";

test.skip(!hasSecrets, "needs .env.local + content/hunt.json");
test.use({ reducedMotion: "reduce" });

async function login(page: import("@playwright/test").Page) {
  await page.getByLabel("Team ID").fill("T00");
  await page.getByLabel("Password", { exact: true }).fill(T00_PASSWORD);
  await page.getByRole("button", { name: /unlock checkpoint|log in/i }).click();
}

async function answer(page: import("@playwright/test").Page, text: string) {
  await page.getByLabel("Your answer").fill(text);
  await page.getByRole("button", { name: /submit answer|claim the treasure/i }).click();
}

test("full T00 run CP-01 → CP-08: every reveal is the exact Section 3 riddle", async ({ page, browser }, info) => {
  const H = hunt();
  const tok = await tokens();
  const secret = await secretWord();
  const gs = await gameSettings(); // organisers may change the attempt policy in /admin
  await resetT00();

  await page.goto(`/s/${tok["CP-01"]}`);
  await expect(page.getByText(/Checkpoint detected · CP—01/i)).toBeVisible();
  await shot(page, "01-login", info.project.name);
  await login(page);
  // students always see their score next to the hint wallet
  await expect(page.getByLabel(/^Score \d+(\.\d+)? points$/)).toBeVisible();

  for (const cp of H.checkpoints) {
    if (cp.order > 1) await page.goto(`/s/${tok[cp.code]}`);
    await expect(page.getByLabel(`Checkpoint ${cp.order}`)).toBeVisible();
    for (const [qi, q] of cp.questions.entries()) {
      await expect(page.getByText(q.prompt, { exact: false })).toBeVisible();
      if (cp.order === 1) {
        // near-miss does not use an attempt
        await answer(page, "processor");
        await expect(page.getByText("(no attempt used)")).toBeVisible();
        await expect(page.getByText(`Attempt 1 of ${gs.full} for full marks`)).toBeVisible();
        await shot(page, "02-question-nearmiss", info.project.name);
      }
      if (cp.order === 2) {
        // 4 wrong answers → 0 marks for this clue + cooldown
        await ageAttempts();
        // one more wrong answer than the full-marks limit → 0 marks for this clue + cooldown
        for (let k = 1; k <= gs.full + 1; k++) {
          await answer(page, `wrong${k}`);
          await expect(page.getByText(/INCORRECT/)).toBeVisible();
          await ageAttempts(); // keep the 5-tries-a-minute rate limit out of this check
        }
        await expect(page.getByText(/Try again in/)).toBeVisible();
        await shot(page, "03-cooldown", info.project.name);
        await expect(page.getByRole("button", { name: /Locked/ })).toBeVisible({ timeout: 5000 });
        await expect(page.getByRole("button", { name: /submit answer/i })).toBeVisible({ timeout: (gs.cooldown + 15) * 1000 });
      }
      if (cp.order === 3) {
        // wrong-order scan reveals nothing new
        await page.goto(`/s/${tok["CP-06"]}`);
        await expect(page.getByText("Wrong turn")).toBeVisible();
        await expect(page.getByText(q.prompt)).toBeVisible();
        await shot(page, "04-wrong-turn", info.project.name);
        // phone B logs in mid-run and sees the same state
        const ctxB = await browser.newContext({ ...info.project.use, reducedMotion: "reduce" });
        const b = await ctxB.newPage();
        await b.goto("/play");
        await login(b);
        await expect(b.getByText(q.prompt)).toBeVisible();
        await ctxB.close();
        await page.goto(`/s/${tok[cp.code]}`);
      }
      if (q.id === "Q07") {
        // paid hint from the wallet (30 points after the first 3 questions)
        await expect(page.getByLabel("Hint wallet 30 points")).toBeVisible();
        await page.getByRole("button", { name: /Low hint, 5 points/ }).click();
        await page.getByRole("button", { name: /Confirm: spend 5 points/ }).click();
        await expect(page.getByLabel("Hint wallet 25 points")).toBeVisible();
        await expect(page.getByText("Low hint", { exact: true })).toBeVisible();
        await shot(page, "07-hint-bought", info.project.name);
      }
      await ageAttempts();
      await answer(page, answerFor(q, secret));
      if (q.clue === 15) {
        await expect(page.getByText("Claimed")).toBeVisible();
        await expect(page.getByLabel(/Judge code \d{4}/)).toBeVisible();
        await expect(page.getByText("Score so far")).toBeVisible();
        await expect(page.getByLabel(/^Score \d+(\.\d+)? points$/)).toBeVisible();
        await shot(page, "09-finish", info.project.name);
      } else if (qi < cp.questions.length - 1) {
        await expect(page.getByText(cp.questions[qi + 1]!.prompt)).toBeVisible();
        await expect(page.getByText("2 of 2 at this checkpoint", { exact: true })).toBeVisible();
        await expect(page.getByText("Question 2 of 2 at this checkpoint")).toBeVisible();
        await expect(page.getByText("Now question 2 of 2")).toBeVisible();
        // typing the previous question's answer into the new one: friendly note, no attempt used
        await answer(page, answerFor(q, secret));
        await expect(page.getByText(/That's the answer to an earlier question/)).toBeVisible();
        await expect(page.getByText("(no attempt used)")).toBeVisible();
        await expect(page.getByText("Attempt 1 of", { exact: false })).toBeVisible();
        await page.getByLabel("Your answer").fill("");
      } else {
        await expect(page.getByText(cp.reveal!.riddle)).toBeVisible();
        await expect(page.getByText(new RegExp(`Find the QR for CP—0${cp.order + 1}`))).toBeVisible();
        if (cp.order === 1) await shot(page, "05-reveal", info.project.name);
        if (cp.reveal!.nudge) {
          await page.getByRole("button", { name: "Need a nudge?" }).click();
          await expect(page.getByText(cp.reveal!.nudge)).toBeVisible();
        }
        if (cp.order === 2) {
          await page.goto(`/s/${tok["CP-01"]}`);
          await expect(page.getByText("Already cleared")).toBeVisible();
          await expect(page.getByText(cp.reveal!.riddle)).toBeVisible();
          await shot(page, "06-already-cleared", info.project.name);
        }
      }
    }
  }
  await resetT00();
});

test("tap targets ≥ 48px and inputs ≥ 16px on the login screen", async ({ page }) => {
  const tok = await tokens();
  await page.goto(`/s/${tok["CP-02"]}`);
  await expect(page.getByLabel("Team ID")).toBeVisible();
  for (const el of await page.locator("button, input").all()) {
    const box = await el.boundingBox();
    if (!box) continue;
    expect(box.height, await el.evaluate((e) => e.outerHTML.slice(0, 60))).toBeGreaterThanOrEqual(48);
  }
  for (const input of await page.locator("input").all()) {
    const fs = await input.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs).toBeGreaterThanOrEqual(16);
  }
});

test("rules, home and unknown QR render branded pages", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByText("Ajay Binay Institute of Technology (Autonomous), Cuttack").first()).toBeVisible();
  await shot(page, "00-home", info.project.name);
  await page.goto("/rules");
  await expect(page.getByText("Organisers' decisions regarding scoring and disqualification will be final.")).toBeVisible();
  await page.goto("/s/ZZZZZZZZ");
  await expect(page.getByText("Unknown QR")).toBeVisible();
  await page.goto("/nowhere-at-all");
  await expect(page.getByText("Off the map")).toBeVisible();
});
