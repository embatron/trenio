import { createFileRoute, Outlet } from "@tanstack/react-router";

import { BlogChrome } from "@/components/blog/blog-public";

export const Route = createFileRoute("/blog")({
  component: BlogLayout,
});

function BlogLayout() {
  return (
    <BlogChrome>
      <Outlet />
    </BlogChrome>
  );
}
