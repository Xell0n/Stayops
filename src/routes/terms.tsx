import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authenticated/terms')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/terms"!</div>
}
