import { newBrowser, newPage, signIn, shot, report, gotoStable, api, waitForHydration, fillStable } from "./lib.mjs";

const results = [];
const S = "quote";
const stamp = `QA${Date.now().toString(36)}`;

const browser = await newBrowser();
try {
  // ---------- 1. Happy path: full wizard ----------
  let quoteId = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/quotations/new");
    await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: 90000 });
    quoteId = new URL(page.url()).pathname.split("/").pop();
    await page.locator("#q-title").waitFor({ state: "visible", timeout: 90000 });
    results.push(report(S, "new quote creates draft + redirects to edit page", Boolean(quoteId && quoteId.length > 10), `id=${quoteId}`, evidence));

    // D3 regression: details gate MUST fire on the redirected edit page (?new=1)
    // (previously the gate was lost on the create→edit remount, letting users advance with empty required fields)
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(1200);
    const gateShown = await page.getByText(/complete these required fields/i).isVisible().catch(() => false);
    const step2 = await page.locator('[data-step="floorplan"]').isVisible().catch(() => false);
    results.push(report(S, "D3 fixed: details gate blocks Continue with empty required fields", gateShown && !step2, `gateShown=${gateShown} advancedToStep2=${step2}`, evidence));
    await page.getByRole("button", { name: "1. Details" }).click();
    await page.waitForTimeout(800);

    // pick existing client
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1500);

    // fill job fields
    await fillStable(page.locator("#q-title"), `QA Roof Repair ${stamp}`);
    await fillStable(page.locator("#q-desc"), "Repair ridge tiles and re-point chimney stack.");
    await fillStable(page.locator("#site-a1"), "42 Tilehurst Road");
    await fillStable(page.locator("#site-city"), "Reading");
    await fillStable(page.locator("#site-pc"), "RG31 7XX");
    await fillStable(page.locator("#site-contact"), "Mr Smith");
    await page.locator("#start").fill("2026-11-02");
    await page.locator("#complete").fill("2026-11-06");
    await fillStable(page.locator("#workers"), "2");
    await fillStable(page.locator("#manhours"), "32");
    await fillStable(page.locator("#hours"), "08:00 - 17:00, Mon-Fri");
    await fillStable(page.locator("#sched"), "Customer on site; access via side gate.");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(2500);

    // Continue from Details lands on Floor plan (step 2); jump to Line items (step 3)
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "3. Line items" }).click();
    await page.waitForTimeout(1000);
    const onItems = await page.locator('[data-step="items"]').isVisible().catch(() => false);
    results.push(report(S, "details filled - Line items step reachable", onItems, `url=${page.url()}`, evidence));

    // add materials item: 10 x GBP 100.00
    await page.locator('select[aria-label="New line item category"]').selectOption({ label: "Materials" });
    await page.getByRole("button", { name: "Add line" }).click();
    await page.locator('input[aria-label="Description"]').last().fill("Concrete tiles");
    await page.locator('input[aria-label="Quantity"]').last().fill("10");
    await page.locator('input[aria-label="Unit cost"]').last().fill("100.00");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1600);

    // add labour item: 5 hrs x GBP 50.00
    await page.locator('select[aria-label="New line item category"]').selectOption({ label: "Labour" });
    await page.getByRole("button", { name: "Add line" }).click();
    await page.locator('input[aria-label="Description"]').last().fill("Roofer labour");
    await page.locator('input[aria-label="Hours"]').last().fill("5");
    await page.locator('input[aria-label="Hourly rate"]').last().fill("50.00");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1600);

    // totals bar shows GROSS (incl. 20% VAT): (10x100 + 5x50) = 1250 net -> 1500 gross
    const totalText = await page.locator("span.text-lg.font-semibold").first().textContent();
    results.push(report(S, "live gross total = GBP 1,500.00 incl VAT (net 1,250.00)", totalText.includes("1,500.00"), `total="${totalText}"`, evidence));

    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "4. Costing" }).click();
    await page.waitForTimeout(900);
    // costing: material markup 10%
    await page.locator("#mat-markup").fill("10");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1800);
    const totalText2 = await page.locator("span.text-lg.font-semibold").first().textContent();
    // materials 1000 + 10% = 1100; labour 250; net 1350; VAT 20% = 270; gross 1620.00
    results.push(report(S, "with 10% material markup, gross total = GBP 1,620.00 incl VAT", totalText2.includes("1,620.00"), `total="${totalText2}"`, evidence));

    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "6. Review" }).click();
    await page.waitForTimeout(1000);

    const onReview = await page.locator('[data-step="review"]').isVisible().catch(() => false);
    const finaliseBtn = page.getByRole("button", { name: /finalise quotation/i });
    const finaliseEnabled = await finaliseBtn.isEnabled();
    results.push(report(S, "review step shows with finalise enabled", onReview && finaliseEnabled, `onReview=${onReview} enabled=${finaliseEnabled}`, evidence));
    await shot(page, "quote-01-review");

    await finaliseBtn.click();
    await page.waitForTimeout(2500);
    const toast = await page.locator("body").textContent();
    const finalised = /finalised|revision/i.test(toast);
    results.push(report(S, "finalise locks revision 1", finalised, `url=${page.url()}`, evidence));

    // reload -> persisted
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    await page.waitForTimeout(1500);
    const titleAfter = await page.locator("#q-title").inputValue().catch(() => "");
    results.push(report(S, "quote persists across reload (autosave)", titleAfter.includes(stamp), `title="${titleAfter}"`, evidence));

    // API cross-check of totals
    const qres = await api(page.context(), `/api/quotations/${quoteId}`);
    const q = qres.body?.data?.quote ?? qres.body?.quote ?? qres.body;
    results.push(report(S, "API: quote persisted with computed totals", q && q.grandTotalPence === 162000, `grand=${q?.grandTotalPence} (expect 162000) status=${q?.status}`, evidence));
    results.push(report(S, "API: 2 line items persisted", q && Array.isArray(q.lineItems) && q.lineItems.length === 2, `items=${q?.lineItems?.length}`, evidence));

    // list shows the quote
    await gotoStable(page, "/quotations");
    const listText = await page.locator("body").textContent();
    results.push(report(S, "quote appears in quotations list", listText.includes(stamp), ""));
    await shot(page, "quote-02-list");

    // PDF download
    const pdfRes = await api(page.context(), `/api/quotations/${quoteId}/pdf`);
    results.push(report(S, "PDF endpoint returns 200 PDF", pdfRes.status === 200 && /pdf/.test(pdfRes.headers.get("content-type") || ""), `status=${pdfRes.status} ct=${pdfRes.headers.get("content-type")}`, evidence));

    // duplicate
    const dupRes = await api(page.context(), `/api/quotations/${quoteId}/duplicate`, { method: "POST" });
    results.push(report(S, "duplicate creates a new draft", dupRes.status === 201 && dupRes.body?.data?.quote?.status === "DRAFT", `status=${dupRes.status}`, evidence));
    await shot(page, "quote-03-final");
  }

  // ---------- 2. Money input edge cases ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/quotations/new");
    await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: 90000 });
    await page.locator("#q-title").waitFor({ state: "visible", timeout: 90000 });
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1200);
    await fillStable(page.locator("#q-title"), `QA Edge ${stamp}`);
    await fillStable(page.locator("#q-desc"), "Edge case testing");
    await fillStable(page.locator("#site-a1"), "1 Edge Lane");
    await fillStable(page.locator("#site-city"), "Edgeville");
    await fillStable(page.locator("#site-pc"), "E1 1EE");
    await fillStable(page.locator("#site-contact"), "Edge");
    await page.locator("#start").fill("2026-11-02");
    await page.locator("#complete").fill("2026-11-06");
    await fillStable(page.locator("#workers"), "1");
    await fillStable(page.locator("#manhours"), "1");
    await fillStable(page.locator("#hours"), "08:00 - 17:00");
    await fillStable(page.locator("#sched"), "n/a");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(2200);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "3. Line items" }).click();
    await page.waitForTimeout(900);
    await page.locator('select[aria-label="New line item category"]').selectOption({ label: "Materials" });
    await page.getByRole("button", { name: "Add line" }).click();
    await page.locator('input[aria-label="Description"]').last().fill("Edge item");
    // negative cost
    await page.locator('input[aria-label="Unit cost"]').last().fill("-50");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1500);
    const totalNeg = await page.locator("span.text-lg.font-semibold").first().textContent();
    results.push(report(S, "negative unit cost handled (no crash, no negative total)", !totalNeg.includes("-"), `total="${totalNeg}"`, evidence));
    // non-numeric junk
    await page.locator('input[aria-label="Unit cost"]').last().fill("abc");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1500);
    const totalJunk = await page.locator("span.text-lg.font-semibold").first().textContent();
    const noError = evidence.pageErrors.length === 0;
    results.push(report(S, "non-numeric unit cost handled gracefully", noError && !/NaN|undefined/.test(totalJunk), `total="${totalJunk}"`, evidence));
    // huge quantity
    await page.locator('input[aria-label="Quantity"]').last().fill("999999");
    await page.locator('input[aria-label="Unit cost"]').last().fill("1000000");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1500);
    const totalHuge = await page.locator("span.text-lg.font-semibold").first().textContent();
    results.push(report(S, "large values render without NaN", !/NaN|undefined/.test(totalHuge), `total="${totalHuge}"`, evidence));
    await shot(page, "quote-04-edge");
  }

  // ---------- 3. XSS escaping in title ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/quotations/new");
    await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: 90000 });
    await page.locator("#q-title").waitFor({ state: "visible", timeout: 90000 });
    const xssTitle = `<script>alert('xss')</script>${stamp}`;
    await fillStable(page.locator("#q-title"), xssTitle);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(2000);
    await gotoStable(page, "/quotations");
    const inner = await page.evaluate(() => document.body.innerHTML);
    const renderedRaw = inner.includes("<script>alert('xss')</script>");
    const titleText = await page.locator("body").textContent();
    results.push(report(S, "XSS title escaped in list (no raw script element)", !renderedRaw && titleText.includes("alert('xss')"), `raw=${renderedRaw}`, evidence));
  }

  // ---------- 4. Status actions: mark sent -> accept to job ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/quotations");
    const listRes = await api(page.context(), "/api/quotations?limit=100");
    const quotes = listRes.body?.data?.items ?? listRes.body?.items ?? [];
    const target = quotes.find((q) => q.status === "DRAFT" && q.title && q.title.includes("QA Roof Repair"));
    if (!target) {
      results.push(report(S, "status actions: draft quote available", false, `drafts=${quotes.filter((q) => q.status === "DRAFT").length}`));
    } else {
      await gotoStable(page, `/quotations/${target.id}`);
      await page.waitForTimeout(1500);
      // DRAFT -> "Mark as sent" -> confirm dialog ("Send")
      const markSent = page.getByRole("button", { name: /mark as sent/i }).first();
      if (await markSent.isVisible().catch(() => false)) {
        await markSent.click();
        const dlg = page.getByRole("alertdialog");
        await dlg.waitFor({ state: "visible", timeout: 8000 });
        await dlg.getByRole("button", { name: /^send$/i }).click();
        await page.waitForTimeout(2500);
      }
      const statusRes = await api(page.context(), `/api/quotations/${target.id}`);
      const st = statusRes.body?.data?.quote?.status ?? statusRes.body?.quote?.status;
      results.push(report(S, "mark as sent (confirm dialog) -> status SENT", st === "SENT", `status=${st}`, evidence));
      // SENT -> "Mark accepted" (no confirm)
      const markAccepted = page.getByRole("button", { name: /mark accepted/i }).first();
      if (await markAccepted.isVisible().catch(() => false)) {
        await markAccepted.click();
        await page.waitForTimeout(2500);
      }
      const statusRes2 = await api(page.context(), `/api/quotations/${target.id}`);
      const st2 = statusRes2.body?.data?.quote?.status ?? statusRes2.body?.quote?.status;
      results.push(report(S, "mark accepted -> status ACCEPTED", st2 === "ACCEPTED", `status=${st2}`, evidence));
      // ACCEPTED -> "Accept to job" -> confirm ("Create") -> navigates to /jobs/[id]
      const acceptBtn = page.getByRole("button", { name: /accept to job/i }).first();
      if (await acceptBtn.isVisible().catch(() => false)) {
        await acceptBtn.click();
        const dlg2 = page.getByRole("alertdialog");
        await dlg2.waitFor({ state: "visible", timeout: 8000 });
        await dlg2.getByRole("button", { name: /^create$/i }).click();
        const jobUrl = await page.waitForURL(/\/jobs\//, { timeout: 20000 }).then(() => page.url()).catch(() => page.url());
        results.push(report(S, "accept to job -> navigates to job page", /\/jobs\//.test(jobUrl), `url=${jobUrl}`, evidence));
      } else {
        results.push(report(S, "accept to job button available", false, "button not visible", evidence));
      }
      await shot(page, "quote-05-accepted");
    }
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => r.result === "FAIL");
console.log(`\n== QUOTE: ${results.length - failed.length}/${results.length} passed ==`);
if (failed.length) { console.log("FAILURES:"); failed.forEach((f) => console.log(` - ${f.name}: ${f.detail}`)); }
process.exit(failed.length ? 1 : 0);
