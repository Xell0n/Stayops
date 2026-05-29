import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Hotel,
  ShieldCheck,
  Users2,
  Wrench,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (session) {
    return <Navigate to="/dashboard" />;
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <img
              src="/logo.png?v=2"
              alt="StayOps"
              className="h-9 w-9 rounded-md object-contain"
            />
            <span>StayOps</span>
          </Link>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link to="/login">Client login</Link>
            </Button>

            <Button asChild>
              <Link to="/demo-request">Request demo</Link>
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-20 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="mb-4 inline-flex rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground">
            Built for boutique hotels, retreats and guest accommodation teams
          </p>

          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
            Run daily hospitality operations from one clear workspace.
          </h1>

          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            StayOps helps teams manage handovers, shift notes, maintenance
            reports, checklists, rooms, departments and operational records
            without relying on paper, spreadsheets or scattered messages.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link to="/demo-request">
                Request demo
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>

            <Button asChild size="lg" variant="outline">
              <Link to="/login">Client login</Link>
            </Button>
          </div>

          <p className="mt-4 text-sm text-muted-foreground">
            Invite-only access for early clients and demo companies.
          </p>
        </div>

        <div className="rounded-3xl border bg-card p-4 shadow-xl">
          <div className="rounded-2xl border bg-muted/30 p-4">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-semibold">Today’s Operations</p>
                <p className="text-sm text-muted-foreground">
                  Live overview for managers and department teams
                </p>
              </div>

              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                Active
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <MiniStat label="Open reports" value="6" />
              <MiniStat label="Shift notes" value="4" />
              <MiniStat label="Checklists" value="34" />
            </div>

            <div className="mt-4 space-y-3">
              <PreviewRow
                title="Maintenance · Room 7 shower"
                detail="Urgent · Assigned to Maintenance"
              />
              <PreviewRow
                title="Housekeeping shift note"
                detail="Late checkout rooms added for today"
              />
              <PreviewRow
                title="Evening handover"
                detail="Submitted by Duty Manager"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="border-y bg-card/50">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:grid-cols-3">
          <Benefit text="Reduce paper and WhatsApp handovers" />
          <Benefit text="Give managers better operational visibility" />
          <Benefit text="Keep staff focused on the right tasks" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight">
            Practical tools for daily hotel operations.
          </h2>

          <p className="mt-3 text-muted-foreground">
            StayOps is designed around the workflows hospitality teams already
            deal with every day.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <FeatureCard
            icon={<ClipboardCheck className="h-5 w-5" />}
            title="Duty Manager Handovers"
            description="Record guest issues, incidents, staffing problems, maintenance notes and outstanding tasks between shifts."
          />

          <FeatureCard
            icon={<FileText className="h-5 w-5" />}
            title="Department Shift Notes"
            description="Managers can post notes to one or multiple departments. Staff only see notes relevant to their department."
          />

          <FeatureCard
            icon={<Wrench className="h-5 w-5" />}
            title="Maintenance Reporting"
            description="Staff can report issues while managers assign tasks, update status, set priority and add internal notes."
          />

          <FeatureCard
            icon={<ClipboardList className="h-5 w-5" />}
            title="Forms & Checklists"
            description="Create operational checklists for rooms, inspections, departments, safety checks and daily tasks."
          />

          <FeatureCard
            icon={<Hotel className="h-5 w-5" />}
            title="In-House Daily"
            description="Track occupied rooms, new guests, VIPs, dietary notes, activities and housekeeping requests."
          />

          <FeatureCard
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Audit Logs & Archives"
            description="Keep visibility over important actions with company logs, archived handovers and archived shift notes."
          />

          <FeatureCard
            icon={<Users2 className="h-5 w-5" />}
            title="Team Roles"
            description="Invite users as staff, managers or admins and control what each role can see or manage."
          />

          <FeatureCard
            icon={<Building2 className="h-5 w-5" />}
            title="Departments & Rooms"
            description="Structure the platform around your real property, departments, rooms and operational teams."
          />

          <FeatureCard
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="Completed Records"
            description="Review completed forms, submitted reports and operational records from one place."
          />
        </div>
      </section>

      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">
              Built for teams currently relying on spreadsheets, paper and
              scattered messages.
            </h2>

            <p className="mt-4 text-primary-foreground/80">
              StayOps gives small hospitality teams a simple operational system
              without the complexity of large enterprise platforms.
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 p-6 backdrop-blur-sm">
            <h3 className="mb-4 text-lg font-semibold">
              Live Operations Dashboard
            </h3>

            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg bg-white/10 p-3">
                <span>Open Maintenance Issues</span>
                <span className="font-semibold">6</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-white/10 p-3">
                <span>Active Handovers</span>
                <span className="font-semibold">3</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-white/10 p-3">
                <span>Shift Notes</span>
                <span className="font-semibold">4</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-white/10 p-3">
                <span>Completed Checklists</span>
                <span className="font-semibold">34</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight">
            Early-access setup for hospitality teams.
          </h2>

          <p className="mt-3 text-muted-foreground">
            StayOps is currently offered through demo, onboarding and setup
            support so the workspace matches your property and departments.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <PricingCard
            title="Demo Workspace"
            price="Free"
            description="See how StayOps works with realistic hospitality workflows."
            features={[
              "Guided walkthrough",
              "Demo users and roles",
              "Example departments",
              "Example handovers and reports",
            ]}
          />

          <PricingCard
            title="Founding Partner"
            price="Custom"
            description="For early clients helping shape the product."
            features={[
              "Preferential early pricing",
              "Workspace setup support",
              "Direct feedback channel",
              "Early feature access",
            ]}
            highlighted
          />

          <PricingCard
            title="Operational Setup"
            price="Custom"
            description="For teams needing help setting up forms, rooms and departments."
            features={[
              "Company workspace setup",
              "Team and department setup",
              "Forms and checklists",
              "Training and onboarding",
            ]}
          />
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-16 text-center">
          <h2 className="text-3xl font-semibold tracking-tight">
            Ready to simplify your daily operations?
          </h2>

          <p className="mx-auto max-w-xl text-muted-foreground">
            Request a demo and see how StayOps can support your team’s daily
            hospitality workflows.
          </p>

          <div className="mt-4 flex justify-center gap-3">
            <Button asChild size="lg">
              <Link to="/demo-request">Request demo</Link>
            </Button>

            <Button asChild size="lg" variant="outline">
              <Link to="/login">Client login</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t bg-background py-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p>© {new Date().getFullYear()} StayOps. All rights reserved.</p>
            <p className="text-xs">Hospitality operations platform.</p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/privacy"
              className="hover:text-foreground hover:underline"
            >
              Privacy Policy
            </Link>

            <Link
              to="/terms"
              className="hover:text-foreground hover:underline"
            >
              Terms & Conditions
            </Link>

            <Link
              to="/cookies"
              className="hover:text-foreground hover:underline"
            >
              Cookie Policy
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-background p-3">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function PreviewRow({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-xl border bg-background p-3">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

function Benefit({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-medium">
      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
      {text}
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
        {icon}
      </div>

      <h3 className="font-semibold">{title}</h3>

      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function PricingCard({
  title,
  price,
  description,
  features,
  highlighted,
}: {
  title: string;
  price: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-6 shadow-sm ${highlighted ? "bg-primary text-primary-foreground" : "bg-card"
        }`}
    >
      <h3 className="font-semibold">{title}</h3>

      <p className="mt-3 text-3xl font-semibold">{price}</p>

      <p
        className={`mt-2 text-sm ${highlighted ? "text-primary-foreground/80" : "text-muted-foreground"
          }`}
      >
        {description}
      </p>

      <ul className="mt-6 space-y-3 text-sm">
        {features.map((feature) => (
          <li key={feature} className="flex gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            {feature}
          </li>
        ))}
      </ul>
    </div>
  );
}