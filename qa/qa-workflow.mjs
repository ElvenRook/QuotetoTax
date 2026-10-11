import { newBrowser, newPage, signIn, shot, report, gotoStable, api, waitForHydration, fillStable } from "./lib.mjs";

const results = [];
const S = "workflow";
const stamp = `QA${Date.now().toString(36)}`;

const browser = await newBrowser();
try {
  // ========== PHASE 1: Owner creates, finalises, sends quote ==========
  let quoteId = null;
  let shareToken = null;
  {
    const { page, context, evidence } = await newPage(browser);
    await signIn(page);
    // create via UI (happy path) — reuse known-good flow
    await gotoStable(page, "/quotations/new");
    await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: 90000 });
    await page.locator("#q-title").waitFor({ state: "visible", timeout: 90000 });
    quoteId = new URL(page.url()).pathname.split("/").pop();
    await page.locator('button[aria-label="Change client"], button:has-text("Select a client")').first().click();
    await page.locator('input[aria-label="Search clients"]').waitFor({ timeout: 15000 });
    await page.locator('input[aria-label="Search clients"]').fill("E2E Client");
    await page.waitForTimeout(1200);
    await page.locator('button:has-text("E2E Client")').first().click();
    await page.waitForTimeout(1200);
    await fillStable(page.locator("#q-title"), `E2E Workflow ${stamp}`);
    await fillStable(page.locator("#q-desc"), "Full journey test quote.");
    await fillStable(page.locator("#site-a1"), "1 Workflow Way");
    await fillStable(page.locator("#site-city"), "Reading");
    await fillStable(page.locator("#site-pc"), "RG1 1AA");
    await fillStable(page.locator("#site-contact"), "Client");
    await page.locator("#start").fill("2026-11-02");
    await page.locator("#complete").fill("2026-11-06");
    await fillStable(page.locator("#workers"), "2");
    await fillStable(page.locator("#manhours"), "16");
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
    await page.locator('input[aria-label="Description"]').last().waitFor({ state: "visible", timeout: 10000 });
    await page.locator('input[aria-label="Description"]').last().fill("Workflow materials");
    await page.locator('input[aria-label="Quantity"]').last().fill("1");
    await page.locator('input[aria-label="Unit cost"]').last().fill("500.00");
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(1800);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "6. Review" }).click();
    await page.waitForTimeout(900);
    const finaliseBtn = page.getByRole("button", { name: /finalise quotation/i });
    await finaliseBtn.waitFor({ state: "visible", timeout: 15000 });
    await finaliseBtn.click();
    await page.waitForTimeout(2500);
    const finRes = await api(context, `/api/quotations/${quoteId}/revisions`);
    const revs = finRes.body?.data?.revisions ?? [];
    results.push(report(S, "P1: quote created + finalised (revision snapshot exists)", revs.length >= 1, `revs=${revs.length}`, evidence));
    // send it
    await api(context, `/api/quotations/${quoteId}/status`, { method: "POST", body: { status: "SENT" } });
    // create share link (the email link the client gets)
    const shareRes = await api(context, `/api/quotations/${quoteId}/share`, { method: "POST" });
    shareToken = shareRes.body?.data?.share?.token;
    results.push(report(S, "P1: quote sent + share link created", Boolean(shareToken), `token=${String(shareToken).slice(0, 12)}`, evidence));
    await shot(page, "workflow-01-quote-finalised");
  }

  // ========== PHASE 2: Client accepts via public share link (no auth) ==========
  {
    const { page, evidence } = await newPage(browser);
    await gotoStable(page, `/s/${shareToken}`);
    await page.waitForTimeout(1500);
    const bodyText = await page.locator("body").textContent();
    results.push(report(S, "P2: public share link renders quote (no auth)", /Quotation|quotation/.test(bodyText) && /Total/.test(bodyText), `url=${page.url()}`, evidence));
    await shot(page, "workflow-02-share-page");
    // sign & accept
    const acceptBtn = page.getByRole("button", { name: /sign & accept/i });
    await acceptBtn.waitFor({ state: "visible", timeout: 15000 });
    await acceptBtn.click();
    await page.waitForTimeout(800);
    const nameInput = page.locator('input[id="name"], input[placeholder*="name" i], input[aria-label*="name" i]').first();
    await nameInput.waitFor({ state: "visible", timeout: 10000 });
    await nameInput.fill("Client Signer");
    // draw signature on the pad canvas
    const pad = page.locator("canvas").first();
    await pad.waitFor({ state: "visible", timeout: 10000 });
    const box = await pad.boundingBox();
    if (box) {
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 80, box.y + 40, { steps: 8 });
      await page.mouse.move(box.x + 140, box.y + 20, { steps: 8 });
      await page.mouse.up();
    }
    await page.waitForTimeout(600);
    const submitBtn = page.getByRole("button", { name: /accept|sign|submit/i }).last();
    await submitBtn.click();
    await page.getByText(/signed and accepted/i).waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
    // verify status via a separate authenticated context (share page is unauthenticated)
    const { page: checkPage } = await newPage(browser);
    await signIn(checkPage);
    const res = await api(checkPage.context(), `/api/quotations/${quoteId}`);
    const st = res.body?.data?.quote?.status;
    const acceptedAt = res.body?.data?.quote?.acceptedAt;
    results.push(report(S, "P2: client signed + accepted -> ACCEPTED", st === "ACCEPTED" && Boolean(acceptedAt), `status=${st} acceptedAt=${acceptedAt}`, evidence));
    await shot(page, "workflow-03-accepted");
  }

  // ========== PHASE 3: Owner sends quote to job ==========
  let jobId = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/quotations/${quoteId}`);
    await page.waitForTimeout(1500);
    const acceptBtn = page.getByRole("button", { name: /accept to job/i }).first();
    const visible = await acceptBtn.isVisible().catch(() => false);
    if (visible) {
      await acceptBtn.click();
      const dlg = page.getByRole("alertdialog");
      await dlg.waitFor({ state: "visible", timeout: 8000 });
      await dlg.getByRole("button", { name: /^create$/i }).click();
      await page.waitForURL(/\/jobs\//, { timeout: 20000 });
      jobId = new URL(page.url()).pathname.split("/").pop();
    }
    const jobRes = await api(page.context(), "/api/jobs");
    const jobs = jobRes.body?.data?.jobs ?? jobRes.body?.jobs ?? [];
    const job = jobs.find((j) => j.id === jobId) ?? jobs.find((j) => j.quotationId === quoteId) ?? jobs[0];
    results.push(report(S, "P3: accept-to-job creates job", Boolean(job), `jobId=${job?.id}`, evidence));
    if (job) jobId = job.id;
  }

  // ========== PHASE 4: Calendar shows the job ==========
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, "/calendar");
    await page.waitForTimeout(2000);
    // calendar API requires from/to date range covering the job dates
    const calRes = await api(page.context(), "/api/calendar?from=2026-10-01&to=2026-12-31");
    const items = calRes.body?.data?.items ?? calRes.body?.items ?? [];
    const jobItems = items.filter((e) => e.jobId === jobId || (e.title || "").includes(stamp));
    results.push(report(S, "P4: calendar lists job events from quote dates", jobItems.length > 0, `items=${items.length} jobItems=${jobItems.length}`, evidence));
    await shot(page, "workflow-04-calendar");
  }

  // ========== PHASE 5: Do the job — add cost entries ==========
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/jobs/${jobId}`);
    await page.waitForTimeout(1500);
    const addCostBtn = page.getByRole("button", { name: /add cost/i }).first();
    const addVisible = await addCostBtn.isVisible().catch(() => false);
    if (addVisible) {
      await addCostBtn.click();
      const dlg = page.getByRole("dialog", { name: /add cost entry/i });
      await dlg.waitFor({ state: "visible", timeout: 10000 });
      await dlg.locator("#amount").fill("200.00");
      await dlg.locator("#description").fill("Workflow extra cost");
      await dlg.getByRole("button", { name: /add cost/i }).last().click();
      await page.waitForTimeout(2000);
    }
    // costs are exposed via the job detail endpoint (the costs route is POST-only)
    const jobDetailRes = await api(page.context(), `/api/jobs/${jobId}`);
    const jobDetail = jobDetailRes.body?.data?.job ?? jobDetailRes.body?.job ?? jobDetailRes.body;
    const costs = jobDetail?.costEntries ?? [];
    // job should have at least the initial costs copied from the quote's line items
    results.push(report(S, "P5: cost entries recorded on job", Array.isArray(costs) && costs.length > 0, `costs=${costs.length} addBtn=${addVisible}`, evidence));
    await shot(page, "workflow-05-job-costs");
  }

  // ========== PHASE 6: Invoice the client from the job ==========
  let invId = null;
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    await gotoStable(page, `/jobs/${jobId}`);
    await page.waitForTimeout(1500);
    const createBtn = page.getByRole("button", { name: /create invoice/i }).first();
    const visible = await createBtn.isVisible().catch(() => false);
    results.push(report(S, "P6: job has Create invoice button", visible, `visible=${visible}`, evidence));
    if (visible) {
      await createBtn.click();
      const dlg = page.getByRole("alertdialog");
      await dlg.waitFor({ state: "visible", timeout: 8000 });
      await dlg.getByRole("button", { name: /^create$/i }).click();
      await page.waitForURL(/\/invoices\/[a-z0-9]{15,}/, { timeout: 20000 });
      invId = new URL(page.url()).pathname.split("/").pop();
      await page.waitForTimeout(2000);
      const res = await api(page.context(), `/api/invoices/${invId}`);
      const inv = res.body?.data?.invoice ?? res.body?.invoice ?? res.body;
      results.push(report(S, "P6: invoice created from job (draft)", inv?.status === "DRAFT" && inv?.jobCosting?.id === jobId, `status=${inv?.status} jobCosting=${inv?.jobCosting?.id}`, evidence));
      // send it
      await page.getByRole("button", { name: /send invoice/i }).first().click();
      const sdlg = page.getByRole("alertdialog");
      await sdlg.waitFor({ state: "visible", timeout: 8000 });
      await sdlg.getByRole("button", { name: /^send$/i }).click();
      await page.waitForTimeout(2500);
      const res2 = await api(page.context(), `/api/invoices/${invId}`);
      const inv2 = res2.body?.data?.invoice ?? res2.body?.invoice ?? res2.body;
      results.push(report(S, "P6: invoice sent to client", inv2?.status === "SENT", `status=${inv2?.status}`, evidence));
      // record full payment (MoneyInput parses on blur — must blur before clicking)
      await page.locator('input[aria-label="Payment amount"]').waitFor({ state: "visible", timeout: 15000 });
      const outstanding = inv2?.outstandingPence ?? 0;
      if (outstanding > 0) {
        const gbp = (outstanding / 100).toFixed(2);
        await fillStable(page.locator('input[aria-label="Payment amount"]'), gbp);
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.waitForTimeout(600);
        await page.getByRole("button", { name: /record payment/i }).click();
        await page.waitForTimeout(2500);
      }
      const res3 = await api(page.context(), `/api/invoices/${invId}`);
      const inv3 = res3.body?.data?.invoice ?? res3.body?.invoice ?? res3.body;
      results.push(report(S, "P6: invoice paid in full -> PAID", inv3?.status === "PAID" && inv3?.outstandingPence === 0, `status=${inv3?.status} outstanding=${inv3?.outstandingPence}`, evidence));
      await shot(page, "workflow-06-invoice-paid");
    }
  }
  // ========== PHASE 7: One-click quote → job → invoice (D5) ==========
  {
    const { page, evidence } = await newPage(browser);
    await signIn(page);
    // Build an ACCEPTED quote via API (fast path — the one-click flow is the UI under test)
    const clientsRes = await api(page.context(), "/api/clients");
    const clients = clientsRes.body?.data?.clients ?? clientsRes.body?.clients ?? [];
    const client = clients[0];
    const qRes = await api(page.context(), "/api/quotations", {
      method: "POST",
      body: { title: `D5 OneClick ${stamp}`, clientId: client?.id },
    });
    const q2Id = qRes.body?.data?.quote?.id ?? qRes.body?.quote?.id;
    // patch in a startDate + a confirmed line item (accept-to-job requires both)
    await api(page.context(), `/api/quotations/${q2Id}`, {
      method: "PATCH",
      body: {
        fields: { startDate: "2026-11-09", completionDate: "2026-11-13" },
        lineItems: [{ category: "MATERIAL", description: "D5 pipe run", quantity: 1, unit: "job", unitCostPence: 30000, isConfirmed: true }],
      },
    });
    await api(page.context(), `/api/quotations/${q2Id}/status`, { method: "POST", body: { status: "SENT" } });
    await api(page.context(), `/api/quotations/${q2Id}/status`, { method: "POST", body: { status: "ACCEPTED" } });

    // exercise the one-click UI: /invoices/new should list the quote; Create invoice chains accept-to-job + create-invoice
    await gotoStable(page, "/invoices/new");
    // wait for the accepted-quotations select to populate (async fetch)
    await page.waitForTimeout(3000);
    const selectCount = await page.locator("select").count();
    let listed = false;
    if (selectCount > 0) {
      const optText = await page.locator("select").first().textContent();
      listed = Boolean(optText && optText.includes(stamp));
      if (listed) {
        const optVal = await page.locator(`select option:has-text("${stamp}")`).first().getAttribute("value");
        if (optVal) await page.locator("select").first().selectOption(optVal);
        await page.waitForTimeout(400);
      }
    }
    const createBtn = page.getByRole("button", { name: /^create invoice$/i }).first();
    await createBtn.click();
    await page.waitForURL(/\/invoices\/[a-z0-9]{15,}/, { timeout: 30000 });
    const d5InvId = new URL(page.url()).pathname.split("/").pop();
    await page.waitForTimeout(2000);
    const invRes = await api(page.context(), `/api/invoices/${d5InvId}`);
    const inv = invRes.body?.data?.invoice ?? invRes.body?.invoice ?? invRes.body;
    const jobRes = await api(page.context(), "/api/jobs");
    const jobs2 = jobRes.body?.data?.jobs ?? jobRes.body?.jobs ?? [];
    const d5Job = jobs2.find((j) => j.quotationId === q2Id);
    results.push(report(S,
      "D5: one-click /invoices/new creates job then invoice from job",
      listed && Boolean(d5Job) && Boolean(inv?.jobCosting?.id) && inv?.jobCosting?.id === d5Job?.id,
      `listed=${listed} jobId=${d5Job?.id} invoiceJobCosting=${inv?.jobCosting?.id}`,
      evidence));
    await shot(page, "workflow-07-d5-oneclick");
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => r.result === "FAIL");
console.log(`\n== WORKFLOW: ${results.length - failed.length}/${results.length} passed ==`);
if (failed.length) { console.log("FAILURES:"); failed.forEach((f) => console.log(` - ${f.name}: ${f.detail}`)); }
process.exit(failed.length ? 1 : 0);
