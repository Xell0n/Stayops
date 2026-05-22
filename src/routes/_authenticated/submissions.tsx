import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/submissions")({
  component: SubmissionsLayout,
});

function SubmissionsLayout() {
  return <Outlet />;
}
