"use client";

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/cn";
import { markdownSlug } from "@/lib/markdown-slug";

/** Flatten markdown children (strings + elements) to plain text for slugs. */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "object" && "props" in node) {
    const props = node.props as { children?: ReactNode };
    return textOf(props.children);
  }
  return "";
}

/**
 * Getting-started guide markdown. Section headings (`# **9. Title**`) get a
 * slug id for TOC jump links (only h1 — sub-headings repeat across sections
 * and would collide) and everything is demoted one level: the page owns the
 * single <h1> via PageHeader, so markdown h1 → h2, h2 → h3, h3 → h4.
 */
export function GuideMarkdown({ content, className }: { content: string; className?: string }) {
  return (
    <div className={cn("prose prose-sm max-w-none dark:prose-invert", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children, ...rest }) => (
            <h2 id={markdownSlug(textOf(children))} className="scroll-mt-6" {...rest}>
              {children}
            </h2>
          ),
          h2: ({ children, ...rest }) => (
            <h3 className="scroll-mt-6" {...rest}>
              {children}
            </h3>
          ),
          h3: ({ children, ...rest }) => (
            <h4 className="scroll-mt-6" {...rest}>
              {children}
            </h4>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
