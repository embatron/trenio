import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/blog/$category")({
  component: () => <Outlet />,
});
