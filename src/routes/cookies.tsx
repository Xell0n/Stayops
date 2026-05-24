import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/cookies")({
  component: CookiePolicyPage,
});

function CookiePolicyPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <div>
          <Link to="/" className="text-sm text-muted-foreground hover:underline">
            ← Back to StayOps
          </Link>

          <h1 className="mt-6 text-3xl font-bold tracking-tight">
            Cookie Policy
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Last updated: 2026
          </p>
        </div>

        <section className="space-y-4 text-sm leading-7 text-muted-foreground">
          <p>
            StayOps uses cookies and similar technologies to operate the
            platform, keep users signed in and provide a secure experience.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            What are cookies?
          </h2>

          <p>
            Cookies are small files stored on your device by your browser. They
            help websites remember information such as login sessions,
            preferences and security settings.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Cookies we use
          </h2>

          <p>StayOps may use:</p>

          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong>Essential cookies:</strong> required for login,
              authentication and security.
            </li>
            <li>
              <strong>Preference cookies:</strong> used to remember interface
              choices where applicable.
            </li>
            <li>
              <strong>Analytics cookies:</strong> only if analytics tools are
              added in the future.
            </li>
          </ul>

          <h2 className="text-xl font-semibold text-foreground">
            Essential cookies
          </h2>

          <p>
            Essential cookies are required for StayOps to work properly. These
            may include cookies or local storage used by authentication services
            to keep users signed in securely.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Managing cookies
          </h2>

          <p>
            You can manage or delete cookies through your browser settings.
            Blocking essential cookies may prevent StayOps from working
            correctly.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Third-party services
          </h2>

          <p>
            StayOps may rely on third-party providers for hosting,
            authentication, database and email delivery. These providers may use
            technologies necessary to deliver their services securely.
          </p>

          <h2 className="text-xl font-semibold text-foreground">
            Contact
          </h2>

          <p>
            For cookie-related questions, contact:{" "}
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