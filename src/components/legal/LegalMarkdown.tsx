import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Server-rendered markdown body for the long-form legal pages. The public
 * policies are maintained as markdown under `src/content/legal/` so the
 * wording stays reviewable as prose; this component supplies the typography
 * and maps every link to a plain anchor (never a prefetching `Link`).
 */
export function LegalMarkdown({ content }: { content: string }) {
  return (
    <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:text-slate-900 prose-headings:font-semibold dark:prose-headings:text-zinc-100 prose-p:text-slate-600 dark:prose-p:text-zinc-400 prose-li:text-slate-600 dark:prose-li:text-zinc-400 prose-strong:text-slate-900 dark:prose-strong:text-zinc-100 prose-a:text-primary-700 dark:prose-a:text-primary-400 prose-a:underline prose-a:underline-offset-2 prose-table:text-xs prose-th:text-slate-700 dark:prose-th:text-zinc-300 prose-td:text-slate-600 dark:prose-td:text-zinc-400">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2 className="mt-8 scroll-mt-6 text-base first:mt-0">{children}</h2>
          ),
          h3: ({ children }) => <h3 className="mt-6 scroll-mt-6 text-sm">{children}</h3>,
          a: ({ href, children }) => (
            <a href={href} className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
              {children}
            </a>
          ),
          pre: ({ children }) => (
            <pre
              className="my-4 overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:bg-zinc-800 dark:text-zinc-200"
              tabIndex={0}
            >
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" tabIndex={0}>
              <table className="w-full min-w-[30rem] border-collapse text-left">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-slate-200 py-2 pr-3 font-semibold dark:border-zinc-700">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-slate-100 py-2 pr-3 align-top dark:border-zinc-800">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
