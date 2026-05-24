import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  component: TermsPage,
});

function TermsPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <div>
          <Link to="/" className="text-sm text-muted-foreground hover:underline">
            ← Back to StayOps
          </Link>

          <h1 className="mt-6 text-3xl font-bold tracking-tight">
            Terms and Conditions
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Last updated: 2026
          </p>
        </div>

        <section className="space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            These Terms and Conditions govern the use of StayOps, a hospitality
            operations platform for managing forms, checklists, submissions,
            teams, handovers and related operational workflows.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Use of the service
          </h2>

          <p>
            Users must only access StayOps if they have been authorised by their
            company or workspace administrator. Users must not attempt to access
            another company’s data or interfere with the operation of the
            platform.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            User accounts
          </h2>

          <p>
            Users are responsible for keeping login details secure. Accounts may
            be deactivated by company administrators or StayOps where access is
            no longer required or where misuse is suspected.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Customer data
          </h2>

          <p>
            Data entered into StayOps remains the responsibility of the company
            or organisation using the platform. Users should ensure that any
            information entered is accurate, appropriate and necessary for
            operational purposes.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Acceptable use
          </h2>

          <p>Users must not:</p>

          <ul className="list-disc space-y-2 pl-6">
            <li>Use StayOps for unlawful purposes</li>
            <li>Upload malicious content or attempt to compromise security</li>
            <li>Access data they are not authorised to view</li>
            <li>Share login credentials with others</li>
            <li>Use the platform in a way that disrupts service availability</li>
          </ul>

          <h2 className="text-xl font-semibold text-foreground">
            Availability
          </h2>

          <p>
            We aim to keep StayOps available and reliable, but we do not
            guarantee uninterrupted service. Maintenance, updates, third-party
            outages or technical issues may affect availability.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Limitation of liability
          </h2>

          <p>
            StayOps is provided to support operational workflows. Businesses
            remain responsible for their own compliance, checks, staff processes
            and operational decisions.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Changes to these terms
          </h2>

          <p>
            We may update these terms from time to time. Continued use of
            StayOps after updates means the updated terms apply.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Contact
          </h2>

          <p>
            For questions about these terms, contact:{" "}
            <a
              href="mailto:support@stayops.co.uk"
              className="font-medium text-primary hover:underline"
            >
              support@stayops.co.uk
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}