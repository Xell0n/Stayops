import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/privacy")({
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <div>
          <Link to="/" className="text-sm text-muted-foreground hover:underline">
            ← Back to StayOps
          </Link>

          <h1 className="mt-6 text-3xl font-bold tracking-tight">
            Privacy Policy
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Last updated: 2026
          </p>
        </div>

        <section className="space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            StayOps is a hospitality operations platform used to manage forms,
            checklists, team information, handovers, rooms, submissions and
            related operational workflows.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Information we collect
          </h2>

          <p>We may collect and process:</p>

          <ul className="list-disc space-y-2 pl-6">
            <li>Name and email address</li>
            <li>Job title, department and role</li>
            <li>Company/workspace information</li>
            <li>Form submissions and operational records</li>
            <li>Feedback submitted through the platform</li>
            <li>Technical information such as login activity and device/browser data</li>
          </ul>

          <h2 className="text-xl font-semibold text-foreground">
            How we use your information
          </h2>

          <p>We use information to:</p>

          <ul className="list-disc space-y-2 pl-6">
            <li>Provide access to the StayOps platform</li>
            <li>Manage company workspaces, users and permissions</li>
            <li>Store and display operational forms and submissions</li>
            <li>Send account, invite and password reset emails</li>
            <li>Improve security, reliability and user experience</li>
            <li>Respond to feedback and support requests</li>
          </ul>

          <h2 className="text-xl font-semibold text-foreground">
            Legal basis
          </h2>

          <p>
            We process personal data where it is necessary to provide the
            service, manage user accounts, fulfil legitimate business interests,
            comply with legal obligations, or where consent has been provided.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Data sharing
          </h2>

          <p>
            We do not sell personal data. We may use trusted service providers
            such as hosting, database, authentication and email providers to
            operate StayOps.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Data security
          </h2>

          <p>
            We use authentication, role-based access control and database access
            rules to help protect workspace data. Users should keep passwords
            secure and only access data they are authorised to view.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Data retention
          </h2>

          <p>
            We keep data for as long as needed to provide the service, maintain
            business records, support operational history, or comply with legal
            requirements. Company administrators may request deletion or export
            of relevant data where applicable.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Your rights
          </h2>

          <p>
            Depending on applicable law, users may have rights to access,
            correct, delete, restrict or object to processing of their personal
            data.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Contact
          </h2>

          <p>
            For privacy questions, contact:{" "}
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