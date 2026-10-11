import { newBrowser, newPage, signIn, shot, report, gotoStable, api, waitForHydration, fillStable } from "./lib.mjs";
import fs from "node:fs";

const results = [];
const S = "clients";
const stamp = `QA${Date.now().toString(36)}`;
const browser = await newBrowser();
try {
  // ---------- 1. Create client (happy path) ----------
  let clientId = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/clients/new");
    await page.locator("#c-name").waitFor({ state: "visible", timeout: 30000 });
    await fillStable(page.locator("#c-name"), `QA Client ${stamp}`);
    await fillStable(page.locator("#c-email"), `qa.client.${stamp}@example.com`);
    await fillStable(page.locator("#c-phone"), "07700 900123");
    await fillStable(page.locator("#c-a1"), "1 QA Street");
    await fillStable(page.locator("#c-city"), "Reading");
    await fillStable(page.locator("#c-pc"), "RG1 1AA");
    await page.getByRole("button", { name: "Add client" }).click();
    await page.waitForTimeout(3000);
    // should redirect to client detail or show in list
    const url = page.url();
    if (url.includes("/clients/")) clientId = url.split("/").pop();
    const res = await api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`);
    const items = res.body?.data?.items ?? res.body?.items ?? [];
    const created = items.find((c) => c.name === `QA Client ${stamp}`);
    results.push(report(S, "create client -> persisted + searchable", Boolean(created), `id=${created?.id} url=${url}`, evidence));
    await shot(page, "clients-01-created");
  }

  // ---------- 2. Validation ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/clients/new");
    await page.locator("#c-name").waitFor({ state: "visible", timeout: 30000 });
    // empty name
    await page.getByRole("button", { name: "Add client" }).click();
    await page.waitForTimeout(1200);
    const nameErr = await page.locator("#c-name").evaluate((el) => el.closest("div")?.querySelector('[role="alert"], .text-red-600, .text-sm.text-red-600')?.textContent || "");
    const stillNew = page.url().includes("/clients/new");
    results.push(report(S, "empty name -> validation error, stays on form", stillNew, `nameErr="${nameErr}"`, evidence));
    // invalid email
    await fillStable(page.locator("#c-name"), `QA Bad ${stamp}`);
    await fillStable(page.locator("#c-email"), "not-an-email");
    await page.getByRole("button", { name: "Add client" }).click();
    await page.waitForTimeout(1200);
    const emailInvalid = await page.locator("#c-email").evaluate((el) => el.getAttribute("aria-invalid"));
    results.push(report(S, "invalid email -> field flagged", emailInvalid === "true" || emailInvalid === "true", `aria-invalid=${emailInvalid}`, evidence));
    await shot(page, "clients-02-validation");
  }

  // ---------- 3. Edit client ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    const res = await (async () => { await gotoStable(page, "/clients"); return api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`); })();
    const items = res.body?.data?.items ?? res.body?.items ?? [];
    const target = items.find((c) => c.name === `QA Client ${stamp}`);
    if (!target) {
      results.push(report(S, "edit: target client exists", false, ""));
    } else {
      await gotoStable(page, `/clients/${target.id}`);
      await page.locator("#c-name").waitFor({ state: "visible", timeout: 30000 });
      await fillStable(page.locator("#c-name"), `QA Client Edited ${stamp}`);
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForTimeout(2500);
      const res2 = await api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`);
      const items2 = res2.body?.data?.items ?? res2.body?.items ?? [];
      const edited = items2.find((c) => c.name === `QA Client Edited ${stamp}`);
      results.push(report(S, "edit client -> name updated", Boolean(edited), `edited=${Boolean(edited)}`, evidence));
    }
  }

  // ---------- 4. Delete client ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/clients");
    const res = await api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`);
    const items = res.body?.data?.items ?? res.body?.items ?? [];
    const target = items.find((c) => c.name === `QA Client Edited ${stamp}`) ?? items.find((c) => c.name?.includes(stamp));
    if (!target) {
      results.push(report(S, "delete: target client exists", false, ""));
    } else {
      // delete from detail page is not available; delete via API confirm flow on list row
      await gotoStable(page, `/clients/${target.id}`);
      await page.waitForTimeout(1000);
      const delBtn = page.getByRole("button", { name: /delete/i }).first();
      if (await delBtn.isVisible().catch(() => false)) {
        await delBtn.click();
        const dlg = page.getByRole("alertdialog");
        await dlg.waitFor({ state: "visible", timeout: 8000 });
        await dlg.getByRole("button", { name: /^delete$/i }).click();
        await page.waitForTimeout(2000);
      } else {
        const delRes = await api(page.context(), `/api/clients/${target.id}`, { method: "DELETE" });
        results.push(report(S, "delete client via API", delRes.status === 200, `status=${delRes.status}`, evidence));
      }
      const res2 = await api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`);
      const items2 = res2.body?.data?.items ?? res2.body?.items ?? [];
      const stillThere = items2.find((c) => c.id === target.id);
      results.push(report(S, "delete client -> removed from list", !stillThere, `stillThere=${Boolean(stillThere)}`, evidence));
    }
  }

  // ---------- 5. CSV import ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/clients");
    await page.locator('input[aria-label="Search clients"]').waitFor({ state: "visible", timeout: 30000 });
    await page.getByRole("button", { name: /import csv/i }).click();
    const modal = page.getByRole("dialog").last();
    await modal.waitFor({ state: "visible", timeout: 8000 });
    // CSV mode is default; upload a file
    const csvPath = `${process.cwd()}/qa/import-test.csv`;
    const csv = ["Name,Email,Phone", `CSV Import A ${stamp},csv.a.${stamp}@example.com,07700 900456`, `CSV Import B ${stamp},csv.b.${stamp}@example.com,07700 900789`, `CSV Import A ${stamp},csv.a.${stamp}@example.com,07700 900456`].join("\n");
    fs.writeFileSync(csvPath, csv);
    await page.locator("#csv-file").setInputFiles(csvPath);
    // wait for preview
    await page.getByText(/ready to import/i).waitFor({ state: "visible", timeout: 20000 });
    const importBtn = page.getByRole("button", { name: /import \d+ clients?/i });
    await importBtn.click();
    await page.getByText(/Imported \d+ client/i).waitFor({ state: "visible", timeout: 20000 });
    await page.getByRole("button", { name: "Done" }).click();
    await page.waitForTimeout(2000);
    const res = await api(page.context(), `/api/clients?q=${encodeURIComponent(stamp)}`);
    const items = res.body?.data?.items ?? res.body?.items ?? [];
    const csvA = items.find((c) => c.name === `CSV Import A ${stamp}`);
    const csvB = items.find((c) => c.name === `CSV Import B ${stamp}`);
    const csvCount = items.filter((c) => c.name?.startsWith("CSV Import")).length;
    results.push(report(S, "CSV import -> clients created", Boolean(csvA) && Boolean(csvB), `a=${Boolean(csvA)} b=${Boolean(csvB)}`, evidence));
    results.push(report(S, "CSV import -> in-file duplicate skipped", csvCount === 2, `count=${csvCount}`, evidence));
    // re-import same file -> all skipped as existing
    await page.getByRole("button", { name: /import csv/i }).click();
    const modal2 = page.getByRole("dialog").last();
    await modal2.waitFor({ state: "visible", timeout: 8000 });
    await page.locator("#csv-file").setInputFiles(csvPath);
    await page.getByText(/already in your list/i).waitFor({ state: "visible", timeout: 20000 });
    const bodyText = await modal2.textContent();
    results.push(report(S, "CSV re-import -> duplicates detected", /already in your list/i.test(bodyText), "", evidence));
    await shot(page, "clients-03-import");
    fs.unlinkSync(csvPath);
  }

  // ---------- 6. Search filter ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/clients");
    await page.locator('input[aria-label="Search clients"]').waitFor({ state: "visible", timeout: 30000 });
    await fillStable(page.locator('input[aria-label="Search clients"]'), "E2E Client");
    await page.waitForTimeout(1500);
    const bodyText = await page.locator("body").textContent();
    const found = bodyText.includes("E2E Client");
    await fillStable(page.locator('input[aria-label="Search clients"]'), "zzzz-nomatch-zzzz");
    await page.waitForTimeout(1500);
    const emptyState = await page.locator("body").textContent();
    const showsEmpty = /no clients|nothing found|no results/i.test(emptyState);
    results.push(report(S, "search filters list", found, "", evidence));
    results.push(report(S, "search no-match -> empty state", showsEmpty, "", evidence));
  }

  // ---------- 7. API validation ----------
  {
    const { page, context } = await newPage(browser);
    await signIn(page);
    const res1 = await api(context, "/api/clients", { method: "POST", body: { name: "" } });
    results.push(report(S, "API: empty name -> 400", res1.status === 400, `status=${res1.status}`));
    const res2 = await api(context, "/api/clients", { method: "POST", body: { name: "X", email: "bad-email" } });
    results.push(report(S, "API: bad email -> 400", res2.status === 400, `status=${res2.status}`));
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => r.result === "FAIL");
console.log(`\n== CLIENTS: ${results.length - failed.length}/${results.length} passed ==`);
if (failed.length) { console.log("FAILURES:"); failed.forEach((f) => console.log(` - ${f.name}: ${f.detail}`)); }
process.exit(failed.length ? 1 : 0);
