import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Hotel,
  ShieldCheck,
  Users2,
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
      <header className="border-b bg-background/90 backdrop-blur">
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
            Built for retreats, boutique hotels and guest accommodation
          </p>

          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
            Hospitality operations, organised in one place.
          </h1>

          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            StayOps helps accommodation teams manage in-house guests, checklists,
            handovers, rooms, departments and completed records without relying
            on paper, spreadsheets or scattered messages.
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
            Access is currently provided after a demo and onboarding session.
          </p>
        </div>

        <div className="rounded-3xl border bg-card p-4 shadow-xl">
          <div className="rounded-2xl border bg-muted/30 p-4">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-semibold">Today’s Operations</p>
                <p className="text-sm text-muted-foreground">
                  Live overview for duty managers
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                Active
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <MiniStat label="In-house guests" value="18" />
              <MiniStat label="VIP guests" value="2" />
              <MiniStat label="Checklists" value="34" />
            </div>

            <div className="mt-4 space-y-3">
              <PreviewRow
                title="Spa Suite · Mrs Taylor"
                detail="VIP guest · Dietary notes added"
              />
              <PreviewRow
                title="Room inspection"
                detail="Completed by Housekeeping"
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
          <Benefit text="Replace paper checklists" />
          <Benefit text="Keep shift notes organised" />
          <Benefit text="Give managers better visibility" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight">
            Everything your operations team needs day to day.
          </h2>
          <p className="mt-3 text-muted-foreground">
            Designed around practical hospitality workflows, not generic task
            management.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <FeatureCard
            icon={<Hotel className="h-5 w-5" />}
            title="In-House Daily"
            description="Track occupied rooms, new guests, VIPs, activities, dietary information and housekeeping requests."
          />

          <FeatureCard
            icon={<ClipboardList className="h-5 w-5" />}
            title="Forms & Checklists"
            description="Create operational checklists for rooms, departments, inspections and daily tasks."
          />

          <FeatureCard
            icon={<ClipboardCheck className="h-5 w-5" />}
            title="Completed Records"
            description="View submitted forms, print reports and keep completed operational records in one place."
          />

          <FeatureCard
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Duty Manager Handovers"
            description="Record guest issues, incidents, maintenance notes, staffing problems and outstanding tasks."
          />

          <FeatureCard
            icon={<Users2 className="h-5 w-5" />}
            title="Team & Roles"
            description="Invite staff, assign roles and organise users by department."
          />

          <FeatureCard
            icon={<Building2 className="h-5 w-5" />}
            title="Departments & Rooms"
            description="Structure the workspace around your actual property, rooms and operational teams."
          />
        </div>
      </section>

      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-7xl px-4 py-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight">
              Built for teams that currently rely on spreadsheets, WhatsApp and
              paper.
            </h2>
            <p className="mt-4 text-primary-foreground/80">
              StayOps gives small hospitality teams a simple system to manage
              daily operations without needing complex enterprise software.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight">
            Simple early-access pricing.
          </h2>
          <p className="mt-3 text-muted-foreground">
            Pricing is flexible during early access and depends on property size,
            setup requirements and support needs.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <PricingCard
            title="Founding Partner"
            price="Custom"
            description="For early clients helping shape StayOps."
            features={[
              "Preferential pricing",
              "Setup support",
              "Direct feedback channel",
              "Early feature access",
            ]}
            highlighted
          />

          <PricingCard
            title="Small Property"
            price="From £49/mo"
            description="For small retreats, boutique hotels and accommodation teams."
            features={[
              "In-House Daily",
              "Forms & Checklists",
              "Handovers",
              "Team roles",
            ]}
          />

          <PricingCard
            title="Multi-Team Operations"
            price="Custom"
            description="For larger teams or properties needing more support."
            features={[
              "Larger team setup",
              "Priority support",
              "Operational reports",
              "Custom onboarding",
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
            Request a demo and see how StayOps can fit your team’s daily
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
            <Link to="/privacy" className="hover:text-foreground hover:underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-foreground hover:underline">
              Terms & Conditions
            </Link>
            <Link to="/cookies" className="hover:text-foreground hover:underline">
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
      className={`rounded-2xl border p-6 shadow-sm ${
        highlighted ? "bg-primary text-primary-foreground" : "bg-card"
      }`}
    >
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-3 text-3xl font-semibold">{price}</p>
      <p
        className={`mt-2 text-sm ${
          highlighted ? "text-primary-foreground/80" : "text-muted-foreground"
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