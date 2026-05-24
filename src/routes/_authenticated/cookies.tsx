import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authenticated/cookies')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/cookies"!</div>
}
