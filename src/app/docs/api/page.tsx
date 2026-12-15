import type { Metadata } from "next";
import Link from "next/link";
import {
  API_BASE_PATH,
  API_CURL_EXAMPLE,
  API_ENDPOINTS,
  API_ERROR_CODES,
  API_KEY_PREFIX,
  API_KEY_SCOPES,
  API_RATE_LIMIT,
  DEFAULT_PAGE_LIMIT,
  KEY_CREATE_RATE_LIMIT,
  MAX_PAGE_LIMIT,
} from "@/lib/api-reference";

export const metadata: Metadata = { title: "API Reference" };

function ScopeBadge({ scope }: { scope: string | null }) {
  if (!scope) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">public</span>;
  return (
    <span className="rounded-full bg-primary-50 px-2 py-0.5 font-mono text-[11px] font-medium text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
      {scope}
    </span>
  );
}

/**
 * Public machine-API reference. Rendered from src/lib/api-reference.ts —
 * the same source that generates /api/openapi.json, so the prose, the spec
 * and the routes cannot drift apart (tests/unit/api-reference.test.ts).
 */
export default function ApiDocsPage() {
  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-10 sm:py-14 dark:bg-zinc-950">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/"
          className="text-sm font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400"
        >
          ← QuotetoTax
        </Link>

        <header className="mt-4">
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl dark:text-zinc-100">API Reference</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Read-only REST API for your quotations, invoices and clients. Version{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-xs dark:bg-zinc-800">v1</code> · machine-readable
            spec at{" "}
            {/* Plain <a>, not next/link: Link prefetches the RSC payload, and a
                route handler serving JSON makes the client JSON.parse an empty
                flight response (dev overlay "Unexpected end of JSON input"). */}
            <a
              href="/api/openapi.json"
              className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400"
            >
              /api/openapi.json
            </a>
          </p>
        </header>

        <div className="mt-6 space-y-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8 dark:bg-zinc-900 dark:ring-zinc-700">
          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Authentication</h2>
            <div className="mt-2 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              <p>
                Every request (except <code>/health</code>) needs an API key sent as a Bearer token:
              </p>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
                {`Authorization: Bearer ${API_KEY_PREFIX}xxxx…`}
              </pre>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>Create and revoke keys in Settings → API keys. The full key is shown once at creation — we store only a SHA-256 hash.</li>
                <li>Keys are scoped. Available scopes: {API_KEY_SCOPES.map((s) => <code key={s} className="rounded bg-slate-100 px-1 dark:bg-zinc-800">{s}</code>)}{" "}— no wildcard scopes exist.</li>
                <li>Server-to-server only: the API sets no CORS headers, so browser JavaScript cannot call it.</li>
              </ul>
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Rate limits</h2>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              <p>
                <strong>{API_RATE_LIMIT.limit} requests per minute per key</strong> (fixed window). Key creation is
                limited to {KEY_CREATE_RATE_LIMIT.limit} per minute per member. Responses carry{" "}
                <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code> and <code>X-RateLimit-Reset</code>;
                on 429 also <code>Retry-After</code> (seconds).
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Pagination &amp; filtering</h2>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              <p>
                List endpoints accept <code>limit</code> (default {DEFAULT_PAGE_LIMIT}, max {MAX_PAGE_LIMIT}) and an
                opaque <code>cursor</code>. Pass the previous response&apos;s <code>nextCursor</code> to fetch the next
                page; <code>null</code> means you have reached the end. Quotation and invoice lists also accept{" "}
                <code>status</code>.
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Response envelope</h2>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
{`// success
{ "data": { … } }

// error (RFC 9457-style)
{ "error": { "message": "…", "code": "invalid_api_key", "details": { … } } }`}
            </pre>
            <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
              Success and error responses are marked <code>Cache-Control: no-store</code> (they contain personal data).
              401/403 responses carry a <code>WWW-Authenticate</code> header per RFC 6750.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Quick start</h2>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
              {API_CURL_EXAMPLE}
            </pre>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Endpoints</h2>
            <div className="mt-3 space-y-4">
              {API_ENDPOINTS.map((ep) => (
                <div key={`${ep.method} ${ep.path}`} className="rounded-xl border border-slate-200 p-4 dark:border-zinc-700">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-zinc-700">
                      {ep.method}
                    </span>
                    <code className="font-mono text-xs font-semibold text-slate-800 dark:text-zinc-200">{ep.path}</code>
                    <ScopeBadge scope={ep.scope} />
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-800 dark:text-zinc-200">{ep.summary}</p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{ep.description}</p>
                  {ep.params.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-zinc-400">
                      {ep.params.map((p) => (
                        <li key={p.name}>
                          <code className="rounded bg-slate-100 px-1 dark:bg-zinc-800">
                            {p.in === "path" ? `{${p.name}}` : p.name}
                            {p.required ? " *" : ""}
                          </code>{" "}
                          — {p.description}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium text-primary-700 dark:text-primary-400">
                      Example response
                    </summary>
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
                      {JSON.stringify({ data: ep.responseExample }, null, 2)}
                    </pre>
                  </details>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Error codes</h2>
            <div className="mt-3 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
              <table className="w-full min-w-[28rem] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-zinc-700">
                    <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">Status</th>
                    <th scope="col" className="py-2 pr-3 font-semibold text-slate-700 dark:text-zinc-300">Code</th>
                    <th scope="col" className="py-2 font-semibold text-slate-700 dark:text-zinc-300">When</th>
                  </tr>
                </thead>
                <tbody>
                  {API_ERROR_CODES.map((e) => (
                    <tr key={e.code} className="border-b border-slate-100 align-top last:border-0 dark:border-zinc-800">
                      <td className="py-2 pr-3 font-mono text-slate-800 dark:text-zinc-200">{e.status}</td>
                      <td className="py-2 pr-3 font-mono text-slate-800 dark:text-zinc-200">{e.code}</td>
                      <td className="py-2 text-slate-600 dark:text-zinc-400">{e.when}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="text-xs text-slate-500 dark:text-zinc-400">
            <p>
              Base path <code>{API_BASE_PATH}</code>. All amounts are integer pence. This API is read-only in v1 —
              writes are not yet exposed. Questions? See Settings → About for the support address, or read the{" "}
              <Link href="/legal/security" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
                Security Policy
              </Link>
              .
            </p>
          </section>
        </div>

        <footer className="mt-6 text-center text-xs text-slate-500 dark:text-zinc-400">
          <Link href="/legal" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
            Legal &amp; compliance
          </Link>
        </footer>
      </div>
    </main>
  );
}
