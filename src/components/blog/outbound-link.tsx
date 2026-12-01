import { createElement, type ReactNode } from "react";

/** Yandex reads the tag; both robots read `rel`. Internal chips stay ordinary links. */
export function OutboundLink({ href, children }: { href: string; children: ReactNode }) {
  return createElement(
    "noindex",
    null,
    <a href={href} rel="noindex nofollow noopener" target="_blank">
      {children}
    </a>,
  );
}
