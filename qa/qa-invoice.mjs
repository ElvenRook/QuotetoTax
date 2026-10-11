import { newBrowser, newPage, signIn, shot, report, gotoStable, api, waitForHydration, fillStable } from "./lib.mjs";

const results = [];
const S = "invoice";
const stamp = `QA${Date.now().toString(36)}`;

const browser = await newBrowser();
try {
  // ---------- 0. DEFECT-D5: quote->invoice mode never finds accepted quotes ----------
  {
    const { page, context } = await newPage(browser);
    await signIn(page);
    // prepare an accepted quote (finalise -> SENT -> ACCEPTED)
    const clientRes = await api(context, "/api/clients?q=E2E Client");
    const cl = (clientRes.body?.data?.items ?? [])[0];
    const createRes = await api(context, "/api/quotations", { method: "POST", body: { clientId: cl?.id ?? null } });
    const q = createRes.body?.data?.quote;
    await api(context, `/api/quotations/${q.id}/revisions`, { method: "POST" });
    await api(context, `/api/quotations/${q.id}/status`, { method: "POST", body: { status: "SENT" } });
    await api(context, `/api/quotations/${q.id}/status`, { method: "POST", body: { status: "ACCEPTED" } });
    const verify = await api(context, `/api/quotations/${q.id}`);
    const isAccepted = verify.body?.data?.quote?.status === "ACCEPTED";
    // now load /invoices/new and check whether the accepted quote is offered
    await gotoStable(page, "/invoices/new");
    await page.waitForTimeout(2000);
    const quoteModeBtn = page.getByRole("button", { name: /from an accepted quotation/i });
    const quoteModeVisible = await quoteModeBtn.isVisible().catch(() => false);
    const createBtn = page.getByRole("button", { name: "Create invoice" });
    const createEnabled = await createBtn.isEnabled().catch(() => false);
    results.push(report(S, "DEFECT-D5: accepted quote exists but /invoices/new never offers quote mode", isAccepted && !quoteModeVisible, `accepted=${isAccepted} quoteMode=${quoteModeVisible} createEnabled=${createEnabled}`));
    await shot(page, "invoice-00-defect-d5");
  }

  // ---------- 1. Create blank invoice with line items ----------
  let invA = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/invoices/new");
    await page.getByRole("button", { name: "Create invoice" }).waitFor({ state: "visible", timeout: 30000 });
    const blankToggle = page.getByRole("button", { name: /blank invoice/i });
    if (await blankToggle.isVisible().catch(() => false)) { await blankToggle.click(); await page.waitForTimeout(600); }
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: "Create invoice" }).click();
    const invUrl = await page.waitForURL(/\/invoices\/[a-z0-9]{15,}/, { timeout: 30000 }).then(() => page.url()).catch(() => page.url());
    invA = invUrl.split("/").pop();
    await page.waitForTimeout(2000);
    // add 2 line items: 2 x GBP 100.00
    const addLineBtn = page.getByRole("button", { name: /add line item/i });
    await addLineBtn.waitFor({ state: "visible", timeout: 30000 });
    for (let i = 0; i < 2; i++) {
      await addLineBtn.click();
      await page.locator('input[aria-label="Description"]').last().waitFor({ state: "visible", timeout: 10000 });
      await page.locator('input[aria-label="Description"]').last().fill(`Invoice line ${i + 1}`);
      await page.locator('input[aria-label="Quantity"]').last().fill("2");
      await page.locator('input[aria-label="Unit price (excl. VAT)"]').last().fill("100.00");
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.waitForTimeout(1500);
    }
    // verify via UI that 2 lines exist
    const lineCount = await page.locator('input[aria-label="Description"]').count();
    results.push(report(S, "blank invoice: 2 line items added in editor", lineCount === 2, `editorLines=${lineCount}`, evidence));
    // let autosave flush, then check API
    await page.waitForTimeout(2500);
    const res = await api(page.context(), `/api/invoices/${invA}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "invoice totals: net GBP 400, VAT GBP 80, gross GBP 480", inv?.netSubtotalPence === 40000 && inv?.vatAmountPence === 8000 && inv?.grandTotalPence === 48000, `net=${inv?.netSubtotalPence} vat=${inv?.vatAmountPence} grand=${inv?.grandTotalPence} items=${inv?.lineItems?.length}`, evidence));
    await shot(page, "invoice-01-draft");
  }

  // ---------- 2. Send invoice A ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/invoices/${invA}`);
    await page.getByRole("button", { name: /send invoice/i }).first().waitFor({ state: "visible", timeout: 30000 });
    await page.getByRole("button", { name: /send invoice/i }).first().click();
    const dlg = page.getByRole("alertdialog");
    await dlg.waitFor({ state: "visible", timeout: 8000 });
    await dlg.getByRole("button", { name: /^send$/i }).click();
    await page.waitForTimeout(2500);
    const res = await api(page.context(), `/api/invoices/${invA}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "send invoice -> status SENT + issue date set", inv?.status === "SENT" && Boolean(inv?.issuedAt), `status=${inv?.status} issuedAt=${inv?.issuedAt}`, evidence));
  }

  // ---------- 3. Partial payment -> PARTIAL ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/invoices/${invA}`);
    await page.locator('input[aria-label="Payment amount"]').waitFor({ state: "visible", timeout: 30000 });
    await fillStable(page.locator('input[aria-label="Payment amount"]'), "100.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await page.waitForTimeout(2500);
    const res = await api(page.context(), `/api/invoices/${invA}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "partial payment GBP 100 -> status PARTIAL", inv?.status === "PARTIAL", `status=${inv?.status}`, evidence));
    results.push(report(S, "outstanding reduced to GBP 380.00", inv?.outstandingPence === 38000, `outstanding=${inv?.outstandingPence}`, evidence));
    await shot(page, "invoice-02-partial");
  }

  // ---------- 4. Overpayment rejected ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/invoices/${invA}`);
    await page.locator('input[aria-label="Payment amount"]').waitFor({ state: "visible", timeout: 30000 });
    await fillStable(page.locator('input[aria-label="Payment amount"]'), "99999.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await page.waitForTimeout(2000);
    const errText = await page.locator('[role="alert"]').first().textContent().catch(() => "");
    const res = await api(page.context(), `/api/invoices/${invA}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "overpayment rejected (status unchanged)", inv?.status === "PARTIAL" && /exceed|outstanding|cannot/i.test(errText), `status=${inv?.status} err="${errText}"`, evidence));
  }

  // ---------- 5. Full payment -> PAID, revise hidden ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/invoices/${invA}`);
    await page.locator('input[aria-label="Payment amount"]').waitFor({ state: "visible", timeout: 30000 });
    await fillStable(page.locator('input[aria-label="Payment amount"]'), "380.00");
    await page.getByRole("button", { name: /record payment/i }).click();
    await page.waitForTimeout(2500);
    const res = await api(page.context(), `/api/invoices/${invA}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "full payment -> status PAID", inv?.status === "PAID", `status=${inv?.status}`, evidence));
    const reviseBtn = page.getByRole("button", { name: /revise invoice/i }).first();
    const reviseVisible = await reviseBtn.isVisible().catch(() => false);
    results.push(report(S, "PAID invoice: revise button hidden", !reviseVisible, `visible=${reviseVisible}`, evidence));
    await shot(page, "invoice-03-paid");
  }

  // ---------- 6. Second invoice: revision flow ----------
  let invB = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/invoices/new");
    await page.getByRole("button", { name: "Create invoice" }).waitFor({ state: "visible", timeout: 30000 });
    const blankToggle = page.getByRole("button", { name: /blank invoice/i });
    if (await blankToggle.isVisible().catch(() => false)) { await blankToggle.click(); await page.waitForTimeout(600); }
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: "Create invoice" }).click();
    const invUrl = await page.waitForURL(/\/invoices\/[a-z0-9]{15,}/, { timeout: 30000 }).then(() => page.url()).catch(() => page.url());
    invB = invUrl.split("/").pop();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /send invoice/i }).first().click();
    const dlg = page.getByRole("alertdialog");
    await dlg.waitFor({ state: "visible", timeout: 8000 });
    await dlg.getByRole("button", { name: /^send$/i }).click();
    await page.waitForTimeout(2500);
    const res = await api(page.context(), `/api/invoices/${invB}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "second invoice sent", inv?.status === "SENT", `status=${inv?.status}`, evidence));
    const reviseBtn = page.getByRole("button", { name: /revise invoice/i }).first();
    const reviseVisible = await reviseBtn.isVisible().catch(() => false);
    results.push(report(S, "SENT invoice: revise button visible", reviseVisible, `visible=${reviseVisible}`, evidence));
    if (reviseVisible) {
      await reviseBtn.click();
      await page.waitForTimeout(2000);
      const costInput = page.locator('input[aria-label="Unit price (excl. VAT)"]').first();
      if (await costInput.isVisible().catch(() => false)) {
        await fillStable(costInput, "150.00");
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.waitForTimeout(1500);
      }
      const saveBtn = page.getByRole("button", { name: /save revision only|save|send updated/i }).first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click();
        await page.waitForTimeout(2500);
      }
      const res2 = await api(page.context(), `/api/invoices/${invB}`);
      const inv2 = res2.body?.data?.invoice ?? res2.body?.invoice ?? res2.body;
      results.push(report(S, "revise sent invoice -> revision bumped to 2", inv2?.revision === 2, `revision=${inv2?.revision}`, evidence));
      const revRes = await api(page.context(), `/api/invoices/${invB}/revisions`);
      const revs = revRes.body?.data?.revisions ?? revRes.body?.revisions ?? [];
      results.push(report(S, "revision history has 2 snapshots", Array.isArray(revs) && revs.length === 2, `revs=${revs.length}`, evidence));
      await shot(page, "invoice-04-revised");
    }
  }

  // ---------- 7. CIS reverse charge (blank invoice) ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/invoices/new");
    await page.getByRole("button", { name: "Create invoice" }).waitFor({ state: "visible", timeout: 30000 });
    const blankToggle = page.getByRole("button", { name: /blank invoice/i });
    if (await blankToggle.isVisible().catch(() => false)) { await blankToggle.click(); await page.waitForTimeout(600); }
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1200);
    await page.locator('input[type="checkbox"]').first().check();
    await page.getByRole("button", { name: "Create invoice" }).click();
    const invUrl = await page.waitForURL(/\/invoices\/[a-z0-9]{15,}/, { timeout: 30000 }).then(() => page.url()).catch(() => page.url());
    const invCis = invUrl.split("/").pop();
    await page.waitForTimeout(2000);
    const res = await api(page.context(), `/api/invoices/${invCis}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "CIS reverse charge -> VAT zeroed", inv && inv.vatAmountPence === 0 && inv.cisVatWouldHaveBeenPence >= 0, `vat=${inv?.vatAmountPence} cisWouldBe=${inv?.cisVatWouldHaveBeenPence}`, evidence));
  }

  // ---------- 8. Void invoice ----------
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/invoices/${invB}`);
    await page.waitForTimeout(1500);
    const voidBtn = page.getByRole("button", { name: /void/i }).first();
    if (await voidBtn.isVisible().catch(() => false)) {
      await voidBtn.click();
      const dlg = page.getByRole("alertdialog");
      await dlg.waitFor({ state: "visible", timeout: 8000 });
      const confirmBtn = dlg.getByRole("button", { name: /void|confirm|yes/i }).first();
      await confirmBtn.click();
      await page.waitForTimeout(2500);
    }
    const res = await api(page.context(), `/api/invoices/${invB}`);
    const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
    results.push(report(S, "void invoice -> status VOID", inv?.status === "VOID", `status=${inv?.status}`, evidence));
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => r.result === "FAIL");
console.log(`\n== INVOICE: ${results.length - failed.length}/${results.length} passed ==`);
if (failed.length) { console.log("FAILURES:"); failed.forEach((f) => console.log(` - ${f.name}: ${f.detail}`)); }
process.exit(failed.length ? 1 : 0);


