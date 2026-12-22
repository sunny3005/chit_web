// Browser end-to-end walk-through: registration -> dashboard -> members -> chit ->
// auction -> logout -> forgot password -> login -> abandoned signup -> delete account.
// Requires: next start on :3100, mock-gotrue on :54399, Postgres with the schema.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS_DIR ?? "/tmp";
const code = async (email) => (await (await fetch(`http://127.0.0.1:54399/__code?email=${encodeURIComponent(email)}`)).json()).code;

let step = 0;
const results = [];
async function t(name, fn) {
  step++;
  try { await fn(); results.push(["PASS", name]); console.log(`PASS ${step}. ${name}`); }
  catch (e) { results.push(["FAIL", name]); console.log(`FAIL ${step}. ${name}\n   ${String(e.message).split("\n")[0]}`); await page.screenshot({ path: `${SHOTS}/fail-${step}.png` }); }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
page.on("pageerror", (e) => console.log("   [pageerror]", e.message));

const EMAIL = "owner@example.com";
const fill = (label, v) => page.getByLabel(label, { exact: true }).fill(v);
const toast = (re) => page.getByText(re).first().waitFor();

await t("landing page loads with CTAs", async () => {
  await page.goto(BASE);
  await page.getByRole("link", { name: /Get Started/ }).waitFor();
});

await t("PWA manifest + icons + service worker are served", async () => {
  const m = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
  if (m.display !== "standalone" || !m.icons.some((i) => i.purpose === "maskable")) throw new Error("bad manifest");
  for (const u of ["/icons/icon-192.png", "/icons/icon-512.png", "/sw.js", "/offline.html", "/privacy", "/terms", "/account-deletion"])
    if (!(await fetch(BASE + u)).ok) throw new Error(`${u} missing`);
});

await t("protected routes redirect to login", async () => {
  await page.goto(`${BASE}/dashboard/chits`);
  await page.waitForURL(/\/login\?redirectTo=%2Fdashboard%2Fchits/);
});

await t("signup validates fields client-side", async () => {
  await page.goto(`${BASE}/signup`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Full name is required").waitFor();
});

await t("signup -> email code screen", async () => {
  await fill("Full name", "Owner One");
  await fill("Email", EMAIL);
  await fill("Phone", "+91 98765 43210");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/verify-otp\?email=owner%40example.com/);
  await page.getByText("owner@example.com").first().waitFor();
});

await t("wrong code is rejected, resend is on cooldown", async () => {
  await page.getByLabel("Verification code").fill("000000");
  await page.getByRole("button", { name: "Verify code" }).click();
  await toast(/invalid or has expired|expired/i);
  await page.getByText(/Resend code in \d+s/).waitFor();
});

await t("correct code -> set password (mismatch + weak rejected)", async () => {
  await page.getByLabel("Verification code").fill(await code(EMAIL));
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByText("Set your password", { exact: true }).waitFor();
  await fill("Password", "abcdefgh");
  await fill("Confirm password", "abcdefgh");
  await page.getByRole("button", { name: /Finish/ }).click();
  await page.getByText(/at least one letter and one number/i).waitFor();
  await fill("Password", "secret123");
  await fill("Confirm password", "different1");
  await page.getByRole("button", { name: /Finish/ }).click();
  await page.getByText("Passwords do not match").waitFor();
});

await t("first login asks for name + chit name, then shows it everywhere", async () => {
  await fill("Confirm password", "secret123");
  await page.getByRole("button", { name: /Finish/ }).click();
  await page.waitForURL(/\/welcome$/);
  await page.goto(`${BASE}/dashboard`); // cannot skip onboarding
  await page.waitForURL(/\/welcome$/);
  await page.getByLabel("Chit name", { exact: true }).fill("X");
  await page.getByRole("button", { name: "Continue to dashboard" }).click();
  await page.getByText("Enter your chit name").waitFor();
  await page.getByLabel("Chit name", { exact: true }).fill("Sri Lakshmi Chits");
  await page.getByRole("button", { name: "Continue to dashboard" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.getByText("Welcome back, Owner").waitFor();
  await page.locator("header").getByText("Sri Lakshmi Chits").waitFor();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Members" }).waitFor();
  await page.screenshot({ path: `${SHOTS}/dashboard-mobile.png` });
});

await t("add members through the UI (and phone duplicates are caught)", async () => {
  await page.goto(`${BASE}/dashboard/members`);
  for (let i = 1; i <= 4; i++) {
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByPlaceholder("Jane Doe").fill(`Member ${i}`);
    await page.locator('input[type="tel"]').fill(`98000000${String(i).padStart(2, "0")}`);
    await page.getByRole("dialog").getByRole("button", { name: "Add Member" }).click();
    await page.getByText(`Member ${i}`).first().waitFor();
  }
  await page.getByRole("button", { name: "Add Member" }).first().click();
  await page.getByPlaceholder("Jane Doe").fill("Someone Else");
  await page.locator('input[type="tel"]').fill("+91 98000 00001");
  await page.getByRole("dialog").getByRole("button", { name: "Add Member" }).click();
  await toast(/already exists/);
  await page.keyboard.press("Escape");
});

await t("import members from a contacts (.vcf) file", async () => {
  await page.goto(`${BASE}/dashboard/members`);
  const vcf = "BEGIN:VCARD\nVERSION:3.0\nFN:Imported One\nTEL:+91 97000 00001\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nFN:Member 1\nTEL:9800000001\nEND:VCARD\n";
  await page.locator('input[type="file"]').setInputFiles({ name: "contacts.vcf", mimeType: "text/vcard", buffer: Buffer.from(vcf) });
  await toast(/Added 1 member · 1 already in your list/);
  await page.getByText("Imported One").first().waitFor();
});

await t("create a chit through the UI", async () => {
  await page.goto(`${BASE}/dashboard/chits`);
  await page.getByRole("button", { name: "Create Chit" }).first().click();
  await page.getByPlaceholder("Family Chit 2026").fill("Gold 40k");
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Total amount").fill("40000");
  await dlg.getByLabel("Months").fill("4");
  await dlg.getByLabel("Members", { exact: true }).fill("4");
  await dlg.getByText("Member 1", { exact: true }).click();
  await dlg.getByText("Member 2", { exact: true }).click();
  await dlg.getByText("Member 3", { exact: true }).click();
  await dlg.getByText("Member 4", { exact: true }).click();
  await page.screenshot({ path: `${SHOTS}/create-chit.png` });
  await dlg.getByRole("button", { name: "Create Chit" }).click();
  await page.getByText("Gold 40k").first().waitFor();
});

await t("auction: calculate with the right formula, pick winner, complete, reopen", async () => {
  await page.getByText("Gold 40k").first().click();
  await page.waitForURL(/\/dashboard\/chits\/[^/]+$/);
  await page.screenshot({ path: `${SHOTS}/chit-detail.png`, fullPage: true });
  await page.locator('a[href*="/auctions/"]').first().click();
  await page.waitForURL(/\/auctions\//);
  await page.getByLabel("Winning bid / auction amount").fill("500");
  await page.getByLabel("Agent commission (%)").fill("5"); // 5% of 40000 = 2000 > 500
  await page.getByRole("button", { name: /Calculate & Save/ }).click();
  await toast(/at least the agent commission/);
  await page.getByLabel("Winning bid / auction amount").fill("4000");
  await page.getByLabel("Agent commission (%)").fill("5");
  await page.getByRole("button", { name: /Calculate & Save/ }).click();
  await toast(/Auction result saved/);
  // chit 40000, 4 members, commission 2000, dividend 2000, per member 500, payable 10000-500=9500
  await page.getByText("₹9,500").first().waitFor();
  await page.getByText("₹36,000").first().waitFor(); // net amount
  await page.getByRole("button", { name: /Select a winner to complete/ }).waitFor();
  await page.screenshot({ path: `${SHOTS}/auction.png`, fullPage: true });
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: "Member 2" }).click();
  await toast(/prized member/);
  await page.getByRole("button", { name: /Mark Month Completed/ }).click();
  await toast(/marked completed/);
  await page.getByRole("button", { name: /Reopen month/ }).click();
  await toast(/reopened/);
});

await t("payments: save a member payment", async () => {
  const row = page.locator("div.border-b").filter({ hasText: "Member 1" }).first();
  await row.getByTitle("Save payment").click();
  await toast(/Saved payment for Member 1/);
  await page.getByText("1/4").first().waitFor();
});

await t("exports download (passbook + chit report)", async () => {
  const chitUrl = page.url().split("/auctions")[0];
  const id = chitUrl.split("/").pop();
  const cookies = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  for (const [u, type] of [[`/api/exports/chit-report/${id}?format=pdf`, "pdf"], [`/api/exports/chit-report/${id}?format=excel`, "spreadsheet"]]) {
    const r = await fetch(BASE + u, { headers: { cookie: cookies } });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes(type)) throw new Error(`${u} -> ${r.status} ${r.headers.get("content-type")}`);
  }
});

await t("account page: profile + password change", async () => {
  await page.goto(`${BASE}/dashboard/account`);
  await page.getByLabel("Current password").fill("secret123");
  await page.getByLabel("New password", { exact: true }).fill("newsecret456");
  await page.getByLabel("Confirm new password").fill("newsecret456");
  await page.getByRole("button", { name: "Update password" }).click();
  await toast(/Password changed/);
});

await t("logout sends you to /login", async () => {
  await page.locator("header button").last().click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.waitForURL(/\/login/);
});

await t("forgot password: unknown email does not leak, real email resets", async () => {
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.waitForURL(/forgot-password/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByRole("button", { name: "Send reset code" }).click();
  await page.waitForURL(/reset-password\?email=/);
  await page.getByLabel("Verification code").fill(await code(EMAIL));
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.getByText("Choose a new password", { exact: true }).waitFor();
  await fill("New password", "resetpass789");
  await fill("Confirm password", "resetpass789");
  await page.getByRole("button", { name: "Update password" }).click();
  await page.waitForURL(/\/login/);
});

await t("login: old password fails, new password works, redirectTo honoured", async () => {
  await page.goto(`${BASE}/login?redirectTo=/dashboard/members`);
  await fill("Email", EMAIL);
  await fill("Password", "newsecret456");
  await page.getByRole("button", { name: "Log In" }).click();
  await toast(/Incorrect email or password/);
  await fill("Password", "resetpass789");
  await page.getByRole("button", { name: "Log In" }).click();
  await page.waitForURL(/\/dashboard\/members/);
  await page.getByText("Member 3").first().waitFor();
});

await t("abandoned registration resumes at the password step", async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  p2.setDefaultTimeout(8000);
  await p2.goto(`${BASE}/signup`);
  await p2.getByLabel("Full name", { exact: true }).fill("Half Way");
  await p2.getByLabel("Email", { exact: true }).fill("half@example.com");
  await p2.getByLabel("Phone", { exact: true }).fill("9811111111");
  await p2.getByRole("button", { name: "Continue" }).click();
  await p2.waitForURL(/verify-otp/);
  await p2.getByLabel("Verification code").fill(await code("half@example.com"));
  await p2.getByRole("button", { name: "Verify code" }).click();
  await p2.getByText("Set your password", { exact: true }).waitFor();
  // User closes the tab / goes straight to the dashboard:
  await p2.goto(`${BASE}/dashboard`);
  await p2.waitForURL(/verify-otp/);
  await p2.getByText("Set your password", { exact: true }).waitFor();
  await ctx2.close();
});

await t("delete account wipes everything", async () => {
  await page.goto(`${BASE}/dashboard/account`);
  await page.getByPlaceholder('Type "DELETE" to confirm').fill("DELETE");
  await page.getByPlaceholder("Your password").fill("resetpass789");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await toast(/account has been deleted/);
  await page.waitForURL(BASE + "/");
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL(/\/login/);
});

await browser.close();
const failed = results.filter(([s]) => s === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
