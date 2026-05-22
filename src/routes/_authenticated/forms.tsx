import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/forms")({
  component: FormsLayout,
});

function FormsLayout() {
  return <Outlet />;
}
