import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { BlogEmbed } from "@/components/blog/blog-embed";
import { BlogFigures } from "@/components/blog/blog-figures";
import { BlogMentionLink } from "@/components/blog/blog-mention-ui";
import { OutboundLink } from "@/components/blog/outbound-link";
import { recordBlogViewFn } from "@/lib/blog/functions";
import type { BlogDocument, BlogSpan } from "@/lib/blog/document";
import type { BlogMention } from "@/lib/blog/mention-suggest";

function SpanLine({ spans, mentions }: { spans: BlogSpan[]; mentions: readonly BlogMention[] }) {
  return spans.map((span, index) => {
    const parts = span.text.split("\n");
    const body = parts.flatMap((part, partIndex) => {
      const piece = <span key={`${index}-${partIndex}`}>{part}</span>;
      return partIndex === 0 ? [piece] : [<br key={`${index}-br-${partIndex}`} />, piece];
    });
    let node: ReactNode = body;
    if (span.bold) node = <strong>{node}</strong>;
    if (span.italic) node = <em>{node}</em>;
    const person = span.mention
      ? mentions.find((item) => item.nick === span.mention)
      : undefined;
    if (person) {
      node = <BlogMentionLink person={person} />;
    } else if (span.mention) {
      node = (
        <Link className="blog-mention" to="/blog/author/$nick" params={{ nick: span.mention }}>
          {node}
        </Link>
      );
    } else if (span.href) {
      node = <OutboundLink href={span.href}>{node}</OutboundLink>;
    }
    return <span key={index}>{node}</span>;
  });
}

export function BlogBody({
  document,
  mentions = [],
}: {
  document: BlogDocument;
  mentions?: readonly BlogMention[];
}) {
  return (
    <div className="blog-body">
      {document.blocks.map((block, index) => {
        if (block.type === "paragraph")
          return (
            <p key={index}>
              <SpanLine spans={block.spans} mentions={mentions} />
            </p>
          );
        if (block.type === "heading") {
          return block.level === 3 ? (
            <h3 key={index}>
              <SpanLine spans={block.spans} mentions={mentions} />
            </h3>
          ) : (
            <h2 key={index}>
              <SpanLine spans={block.spans} mentions={mentions} />
            </h2>
          );
        }
        if (block.type === "quote")
          return (
            <blockquote key={index}>
              <SpanLine spans={block.spans} mentions={mentions} />
            </blockquote>
          );
        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <SpanLine spans={item} mentions={mentions} />
                </li>
              ))}
            </List>
          );
        }
        if (block.type === "table") {
          const [head, ...body] = block.rows;
          return (
            <div key={index} className="blog-table">
              <table>
                {head ? (
                  <thead>
                    <tr>
                      {head.map((cell, cellIndex) => (
                        <th key={cellIndex} scope="col">
                          <SpanLine spans={cell} mentions={mentions} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {body.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>
                          <SpanLine spans={cell} mentions={mentions} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === "image")
          return (
            <BlogFigures key={index} layout="tile" images={[{ src: block.src, alt: block.alt }]} />
          );
        if (block.type === "gallery")
          return <BlogFigures key={index} layout={block.layout} images={block.images} />;
        if (
          block.type === "youtube" ||
          block.type === "instagram" ||
          block.type === "threads" ||
          block.type === "tiktok"
        )
          return <BlogEmbed key={index} type={block.type} url={block.url} />;
        return null;
      })}
    </div>
  );
}

/** Asks the server to store one visit. The owner and staff do not send it. */
export function BlogViewPing({ id, skip }: { id: string; skip: boolean }) {
  useEffect(() => {
    if (skip) return;
    const src = new URLSearchParams(window.location.search).get("src") ?? "";
    void recordBlogViewFn({
      data: { id, referrer: document.referrer.slice(0, 500), src: src.slice(0, 16) },
    });
  }, [id, skip]);
  return null;
}
