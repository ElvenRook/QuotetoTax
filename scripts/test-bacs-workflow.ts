/**
 * End-to-end test: BACS share-to-payment workflow
 *
 * Tests the full flow:
 * 1. Log in as seed user
 * 2. List invoices, find a SENT one
 * 3. Create a share link
 * 4. Resolve share link - verify bank details present
 * 5. Download share PDF - verify valid PDF
 * 6. Record a full payment - verify status changes to PAID
 * 7. Verify share page still works after payment
 */

export {};

const BASE = "http://localhost:3000";
const EMAIL = "owner@example.com";
const PASSWORD = "Passw0rd!2026";

let cookie = "";

async function api(path: string, opts: RequestInit = {}) {
  const method = (opts.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string> || {}),
  };
  if (cookie) headers["Cookie"] = cookie;
  if (method === "POST" || method === "PATCH" || method === "PUT" || method === "DELETE") {
    if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${BASE}${path}`, { ...opts, headers, redirect: "manual" });
  return res;
}

async function apiJson(path: string, opts: RequestInit = {}) {
  const res = await api(path, opts);
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, data: parsed, raw: text.substring(0, 500) };
}

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`  PASS: ${msg}`);
  }
}

// ─── Step 1: Login ─────────────────────────────────────────────
async function login() {
  console.log("\n1. Logging in...");

  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": BASE,
      "Referer": `${BASE}/auth/signin`,
    },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    redirect: "manual",
  });

  console.log(`  Login response: ${res.status} ${res.statusText}`);

  // Extract ALL set-cookie headers
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const rawSetCookie = res.headers.get("set-cookie");
  console.log(`  Set-Cookie count: ${setCookies.length}`);
  for (const c of setCookies) {
    console.log(`    ${c.split(";")[0]}`);
  }

  // Read response body
  const bodyText = await res.text();
  console.log(`  Body: ${bodyText.substring(0, 300)}`);

  // Find the session token cookie
  for (const c of setCookies) {
    if (c.startsWith("qtt.session_token=")) {
      cookie = c.split(";")[0];
      break;
    }
  }
  if (!cookie && rawSetCookie) {
    const match = rawSetCookie.match(/qtt\.session_token=([^;]+)/);
    if (match) cookie = `qtt.session_token=${match[1]}`;
  }

  assert(!!cookie, `Session cookie obtained`);
  if (cookie) console.log(`  Cookie: ${cookie.substring(0, 40)}...`);
}

// ─── Step 2: List invoices, find a SENT one ────────────────────
let sentInvoiceId = "";
let sentInvoiceNumber = "";
let grandTotalPence = 0;

async function findSentInvoice() {
  console.log("\n2. Finding a SENT invoice...");
  console.log(`  Using cookie: ${cookie ? cookie.substring(0, 30) + "..." : "NONE"}`);

  const res = await api("/api/invoices");
  console.log(`  Invoices response: ${res.status}`);
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any;
  try { data = JSON.parse(text); } catch { data = text; }

  if (res.status !== 200) {
    console.log(`  Response body: ${typeof data === "string" ? data.substring(0, 300) : JSON.stringify(data).substring(0, 300)}`);
    return;
  }

  const invoices = data?.data?.items ?? data?.items ?? [];
  console.log(`  Found ${invoices.length} invoices total (API total: ${data?.total ?? "N/A"})`);

  // Find SENT/PARTIAL/OVERDUE
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let sent = invoices.find((i: any) => i.status === "SENT" || i.status === "PARTIAL" || i.status === "OVERDUE");

  if (!sent) {
    // Try status-filtered list to find a usable invoice
    console.log("  No sent invoices in dashboard stats — trying status-filtered list...");
    for (const s of ["SENT", "PARTIAL", "OVERDUE", "DRAFT"]) {
      const filteredRes = await apiJson(`/api/invoices?status=${s}`);
      const filtered = filteredRes.data?.data?.items ?? filteredRes.data?.items ?? [];
      if (filtered.length > 0) {
        console.log(`  Found ${filtered.length} ${s} invoice(s) via status filter`);
        if (s === "DRAFT") {
          // Send the DRAFT first
          const draft = filtered[0];
          console.log(`  Sending DRAFT ${draft.invoiceNumber}...`);
          const sendRes = await api(`/api/invoices/${draft.id}/status`, {
            method: "POST",
            body: JSON.stringify({ status: "SENT" }),
          });
          const _sendBody = await sendRes.json().catch(() => ({}));
          console.log(`  Send status: ${sendRes.status}`);
          if (sendRes.status === 200) {
            sent = { ...draft, status: "SENT" };
          }
        } else {
          sent = filtered[0];
        }
        break;
      }
    }
  }

  if (sent) {
    sentInvoiceId = sent.id;
    sentInvoiceNumber = sent.invoiceNumber;
    grandTotalPence = Number(sent.grandTotalPence ?? 0);
    console.log(`  Using invoice: ${sent.invoiceNumber} (${sent.status}) — £${(grandTotalPence / 100).toFixed(2)}`);
  } else {
    console.log("  No SENT/PARTIAL/OVERDUE invoices found. Creating one...");
    // Find any client first
    const clientsRes = await apiJson("/api/clients");
    const clients = clientsRes.data?.data?.items ?? clientsRes.data?.items ?? [];
    if (clients.length === 0) {
      console.error("  No clients found. Cannot create test invoice.");
      return;
    }
    // Create a draft invoice, then send it
    const createRes = await apiJson("/api/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "BACS Test Invoice",
        description: "Automated test invoice for BACS workflow",
        clientId: clients[0].id,
      }),
    });
    console.log(`  Created invoice: ${JSON.stringify(createRes.data?.invoice?.invoiceNumber ?? createRes)}`);
    if (createRes.data?.invoice) {
      sentInvoiceId = createRes.data.invoice.id;
      sentInvoiceNumber = createRes.data.invoice.invoiceNumber;
      grandTotalPence = Number(createRes.data.invoice.grandTotalPence ?? 0);

      // Send it to change status to SENT
      const sendRes = await apiJson(`/api/invoices/${sentInvoiceId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      });
      console.log(`  Sent invoice: status ${sendRes.status}`);
    }
  }
}

// ─── Step 3: Create a share link ───────────────────────────────
let shareToken = "";
let shareUrl = "";

async function createShareLink() {
  console.log("\n3. Creating share link...");

  const { status, data } = await apiJson(`/api/invoices/${sentInvoiceId}/share`, {
    method: "POST",
  });

  assert(status === 200, `Share API: ${status}`);
  // Response shape: { ok: true, data: { share: { token, url, ... } } }
  const share = data?.data?.share ?? data?.share;
  if (share) {
    shareToken = share.token;
    shareUrl = share.url;
    console.log(`  Share URL: ${shareUrl}`);
  } else {
    console.log(`  Response: ${JSON.stringify(data).substring(0, 300)}`);
  }
}

// ─── Step 4: Resolve share link — verify bank details ──────────
async function verifySharePage() {
  console.log("\n4. Verifying share page has bank details...");

  if (!shareToken) {
    console.log("  SKIP: No share token");
    return;
  }

  // The share page is server-rendered, so we fetch the HTML
  const res = await fetch(`${BASE}/s/${shareToken}`, {
    headers: { Accept: "text/html" },
  });
  const html = await res.text();

  assert(res.status === 200, `Share page: ${res.status}`);

  // Check for bank details in the HTML
  const hasAccountName = html.includes("Acme Roofing Ltd");
  const hasSortCode = html.includes("12-34-56");
  const hasAccountNumber = html.includes("12345678");
  const hasBankName = html.includes("Barclays");
  const hasPaymentRef = html.includes(sentInvoiceNumber);
  const hasHowToPay = html.includes("How to pay");
  const hasBacs = html.includes("BACS");

  assert(hasHowToPay, '"How to pay" section present');
  assert(hasBacs, '"BACS" text present');
  assert(hasAccountName, 'Account name "Acme Roofing Ltd" present');
  assert(hasSortCode, 'Sort code "12-34-56" present');
  assert(hasAccountNumber, 'Account number "12345678" present');
  assert(hasBankName, 'Bank name "Barclays" present');
  assert(hasPaymentRef, `Payment reference "${sentInvoiceNumber}" present`);

  // Check for the invoice number on the page
  const hasInvoiceNumber = html.includes(sentInvoiceNumber);
  assert(hasInvoiceNumber, `Invoice number "${sentInvoiceNumber}" present`);
}

// ─── Step 5: Download share PDF — verify valid ─────────────────
async function verifySharePdf() {
  console.log("\n5. Verifying share PDF...");

  if (!shareToken) {
    console.log("  SKIP: No share token");
    return;
  }

  const res = await fetch(`${BASE}/api/share/${shareToken}/pdf`);
  assert(res.status === 200, `Share PDF: ${res.status}`);

  if (res.status === 200) {
    const contentType = res.headers.get("content-type");
    assert(contentType?.includes("application/pdf") ?? false, `Content-Type is PDF: ${contentType}`);

    const buffer = Buffer.from(await res.arrayBuffer());
    const header = buffer.subarray(0, 5).toString("latin1");
    assert(header === "%PDF-", `PDF starts with %PDF- header (${buffer.length} bytes)`);
    console.log(`  PDF size: ${buffer.length} bytes — valid PDF generated`);
  }
}

// ─── Step 6: Record a full payment — verify PAID ───────────────
async function recordPayment() {
  console.log("\n6. Recording full payment...");

  if (!sentInvoiceId || grandTotalPence <= 0) {
    console.log("  SKIP: No invoice to pay or amount is 0");
    return;
  }

  const { status, data } = await apiJson(`/api/invoices/${sentInvoiceId}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      amountPence: grandTotalPence,
      method: "BACS",
      reference: `Test payment for ${sentInvoiceNumber}`,
      receivedAt: new Date().toISOString().split("T")[0],
    }),
  });

  assert(status === 200, `Payment API: ${status}`);
  const invoice = data?.data?.invoice ?? data?.invoice;
  if (invoice) {
    const newStatus = invoice.status;
    assert(newStatus === "PAID", `Invoice status changed to PAID (was SENT, now ${newStatus})`);
    console.log(`  Invoice ${sentInvoiceNumber} is now ${newStatus}`);
  } else {
    console.log(`  Response: ${JSON.stringify(data).substring(0, 300)}`);
  }
}

// ─── Step 7: Verify share still works after payment ────────────
async function verifyShareAfterPayment() {
  console.log("\n7. Verifying share page still works after payment...");

  if (!shareToken) {
    console.log("  SKIP: No share token");
    return;
  }

  const res = await fetch(`${BASE}/s/${shareToken}`);
  const html = await res.text();

  assert(res.status === 200, `Share page after payment: ${res.status}`);

  const hasPaid = html.includes("Paid") || html.includes("paid");
  const hasBankDetails = html.includes("How to pay");
  assert(hasPaid, 'Shows "Paid" status');
  assert(hasBankDetails, "Bank details still visible after payment");
}

// ─── Run all steps ─────────────────────────────────────────────
async function main() {
  console.log("=== BACS Workflow E2E Test ===");
  console.log(`Target: ${BASE}`);

  try {
    await login();
    await findSentInvoice();
    await createShareLink();
    await verifySharePage();
    await verifySharePdf();
    await recordPayment();
    await verifyShareAfterPayment();
  } catch (e) {
    console.error(`\nFATAL ERROR: ${e}`);
    process.exitCode = 1;
  }

  console.log("\n=== Test Complete ===");
}

main();
