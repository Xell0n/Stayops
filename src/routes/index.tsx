import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Hotel,
  LayoutDashboard,
  LockKeyhole,
  MessageSquare,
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
        Loading...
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

          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#how-it-works" className="hover:text-foreground">
              How It Works
            </a>
            <a href="#example-platform" className="hover:text-foreground">
              Example Platform
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link to="/login">Client Login</Link>
            </Button>

            <Button asChild>
              <Link to="/demo-request">Book a Discovery Call</Link>
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-20 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:py-24">
        <div>
          <p className="mb-5 inline-flex rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground">
            Bespoke hospitality operations platforms
          </p>

          <h1 className="max-w-4xl text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
            Hospitality software built around your business.
          </h1>

          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            Custom operations platforms designed for hotels, resorts and hospitality businesses.
          </p>

          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            From digital forms and maintenance to housekeeping, compliance and operational
            workflows, every platform is tailored to the way your business works - not the other
            way around.
          </p>

          <p className="mt-6 max-w-2xl rounded-2xl border bg-card p-4 text-sm font-medium leading-6">
            Bespoke hospitality platforms typically start from £5,000. Every project is quoted
            individually according to requirements, customisation and implementation scope.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link to="/demo-request">
                Book a Discovery Call
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>

            <Button asChild size="lg" variant="outline">
              <a href="#example-platform">View Example Platform</a>
            </Button>
          </div>

          <p className="mt-5 max-w-2xl text-sm text-muted-foreground">
            Bespoke platform discovery, design, configuration, development, deployment, training
            and handover for hospitality operations.
          </p>
        </div>

        <div id="example-platform" className="rounded-3xl border bg-card p-4 shadow-xl">
          <div className="rounded-2xl border bg-muted/30 p-5">
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold">Example Operations Platform</p>
                <p className="text-sm text-muted-foreground">
                  A sample deployment view for a hospitality team
                </p>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Example
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <MiniStat label="Open tasks" value="12" />
              <MiniStat label="Forms today" value="28" />
              <MiniStat label="Departments" value="6" />
            </div>

            <div className="mt-5 space-y-3">
              <PreviewRow
                title="Housekeeping room checks"
                detail="Configured around the client's room process"
              />
              <PreviewRow
                title="Maintenance escalation"
                detail="Priorities, assignments and status visibility"
              />
              <PreviewRow
                title="SharePoint document storage"
                detail="Optional PDF export where Microsoft 365 is in scope"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="border-y bg-card/50">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 md:grid-cols-3">
          <Benefit text="Built around existing operational processes" />
          <Benefit text="Configured for each client's roles and workflows" />
          <Benefit text="Scoped, quoted and delivered as a bespoke project" />
        </div>
      </section>

      <Section id="problem" eyebrow="The Problem" title="Generic tools do not always match hospitality operations.">
        <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <p className="text-lg leading-8 text-muted-foreground">
            Hospitality teams often rely on a mix of paper forms, spreadsheets, messages and
            disconnected systems. Off-the-shelf products can help, but they may still require the
            business to reshape its processes around the software.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <ProblemPoint text="Operational records spread across paper, spreadsheets and messages." />
            <ProblemPoint text="Inflexible workflows that do not reflect how departments actually work." />
            <ProblemPoint text="Paying monthly for functionality that only partly matches the business." />
            <ProblemPoint text="Managers lacking a clear view of forms, issues, handovers and reports." />
          </div>
        </div>
      </Section>

      <Section eyebrow="Our Solution" title="A reusable framework, configured for each client.">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4 text-muted-foreground">
            <p>
              StayOps uses a reusable hospitality operations framework to create customised
              platforms for individual businesses.
            </p>
            <p>
              Each project is designed around existing operational processes, departments and
              responsibilities, forms and checklists, permissions and user roles, reporting needs,
              escalation routes, communication workflows and Microsoft 365 or SharePoint
              requirements where included in scope.
            </p>
            <p>
              The capabilities shown below are examples. They are scoped individually and are not
              automatically included in every project.
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-6">
            <h3 className="font-semibold">A platform can be shaped around:</h3>
            <div className="mt-5 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
              <ChecklistItem text="Departments and responsibilities" />
              <ChecklistItem text="Forms and operational records" />
              <ChecklistItem text="User roles and permissions" />
              <ChecklistItem text="Reporting and dashboard needs" />
              <ChecklistItem text="Escalation workflows" />
              <ChecklistItem text="Microsoft 365 and SharePoint scope" />
            </div>
          </div>
        </div>
      </Section>

      <Section eyebrow="Example Capabilities" title="Possible modules and platform capabilities.">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <CapabilityCard icon={<Hotel className="h-5 w-5" />} title="Housekeeping" />
          <CapabilityCard icon={<Wrench className="h-5 w-5" />} title="Maintenance" />
          <CapabilityCard icon={<ClipboardList className="h-5 w-5" />} title="Digital forms and checklists" />
          <CapabilityCard icon={<ClipboardCheck className="h-5 w-5" />} title="Daily operations" />
          <CapabilityCard icon={<FileText className="h-5 w-5" />} title="Shift handovers" />
          <CapabilityCard icon={<MessageSquare className="h-5 w-5" />} title="Staff communication" />
          <CapabilityCard icon={<Users2 className="h-5 w-5" />} title="Contractors and visitors" />
          <CapabilityCard icon={<ShieldCheck className="h-5 w-5" />} title="Compliance records" />
          <CapabilityCard icon={<LayoutDashboard className="h-5 w-5" />} title="Dashboards" />
          <CapabilityCard icon={<FileText className="h-5 w-5" />} title="Reports" />
          <CapabilityCard icon={<LockKeyhole className="h-5 w-5" />} title="Audit logs" />
          <CapabilityCard icon={<FileText className="h-5 w-5" />} title="PDF generation" />
          <CapabilityCard icon={<Bell className="h-5 w-5" />} title="Notifications" />
          <CapabilityCard icon={<LockKeyhole className="h-5 w-5" />} title="Microsoft 365 authentication where scoped" />
          <CapabilityCard icon={<Building2 className="h-5 w-5" />} title="SharePoint document management where scoped" />
          <CapabilityCard icon={<CheckCircle2 className="h-5 w-5" />} title="Bespoke workflows and modules" />
        </div>
      </Section>

      <section id="how-it-works" className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-7xl px-4 py-20">
          <div className="max-w-3xl">
            <p className="text-sm font-medium uppercase tracking-wide text-primary-foreground/70">
              How We Work
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              A structured delivery process from discovery to handover.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <ProcessCard number="1" title="Discovery">
              We learn how the business currently operates, where information is lost and what the
              team needs from a digital platform.
            </ProcessCard>
            <ProcessCard number="2" title="Design">
              We map workflows, permissions, modules, data requirements and the user experience.
            </ProcessCard>
            <ProcessCard number="3" title="Development and Configuration">
              We configure the StayOps framework and develop the agreed client-specific
              functionality.
            </ProcessCard>
            <ProcessCard number="4" title="Testing">
              We test the platform against agreed workflows, forms, roles and operational
              scenarios.
            </ProcessCard>
            <ProcessCard number="5" title="Deployment">
              The platform is deployed to the hosting arrangement, domain or subdomain agreed for
              the project.
            </ProcessCard>
            <ProcessCard number="6" title="Training and Handover">
              Administrators and key users receive training and suitable handover documentation.
            </ProcessCard>
            <ProcessCard number="7" title="Six Months of Defect Support">
              For six months after launch, defects within the agreed delivered scope are supported.
            </ProcessCard>
            <ProcessCard number="+" title="Future Development">
              New features, workflow changes, redesigns and integrations are separately scoped and
              quoted.
            </ProcessCard>
          </div>

          <p className="mt-6 max-w-4xl text-sm leading-6 text-primary-foreground/80">
            Defect support covers faults where delivered functionality does not behave as agreed.
            It does not include new features, workflow changes, redesigns or new integrations.
          </p>
        </div>
      </section>

      <Section eyebrow="Ownership and Infrastructure" title="Configured for one client, licensed from the StayOps framework.">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4 text-muted-foreground">
            <p>
              Each deployment is configured for a specific client. A platform can use its own
              branding, users, roles, workflows, database and hosting arrangement.
            </p>
            <p>
              The infrastructure and hosting model are agreed during project discovery. The client
              controls its operational data and authorised access arrangements.
            </p>
            <p>
              Where included, the platform can connect to the client's Microsoft 365 and SharePoint
              environment.
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-6 text-sm leading-7 text-muted-foreground">
            <p>
              StayOps retains ownership of the reusable framework, generic components and core
              source code. The client receives a licence to use its customised deployment.
              Source-code ownership is not transferred unless explicitly agreed in writing.
            </p>
          </div>
        </div>
      </Section>

      <Section eyebrow="Pricing" title="Bespoke projects, scoped individually.">
        <div className="rounded-3xl border bg-card p-6 shadow-sm md:p-8">
          <p className="text-2xl font-semibold tracking-tight">
            Bespoke hospitality platforms typically start from £5,000.
          </p>

          <div className="mt-6 grid gap-4 text-sm leading-7 text-muted-foreground md:grid-cols-2">
            <p>
              Every project is quoted individually based on requirements, customisation,
              complexity, implementation scope and deployment arrangements.
            </p>
            <p>
              Hosting and infrastructure costs are discussed separately. Optional ongoing support,
              future development and third-party integrations are assessed and priced separately.
              Integrations depend on feasibility, API availability, permissions and third-party
              licensing.
            </p>
          </div>
        </div>
      </Section>

      <section className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-16 text-center">
          <h2 className="text-3xl font-semibold tracking-tight">
            Ready to modernise your operations?
          </h2>

          <p className="mx-auto max-w-2xl text-muted-foreground">
            Book a free discovery call and let's design a platform around the way your business
            works.
          </p>

          <div className="mt-4 flex justify-center gap-3">
            <Button asChild size="lg">
              <Link to="/demo-request">Book a Discovery Call</Link>
            </Button>

            <Button asChild size="lg" variant="outline">
              <a href="#example-platform">View Example Platform</a>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t bg-background py-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p>© {new Date().getFullYear()} StayOps. All rights reserved.</p>
            <p className="text-xs">Bespoke hospitality operations platforms.</p>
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

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mx-auto max-w-7xl px-4 py-20">
      <div className="mb-10 max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          {eyebrow}
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      </div>
      {children}
    </section>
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

function ProblemPoint({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5 text-sm leading-6 text-muted-foreground">
      {text}
    </div>
  );
}

function ChecklistItem({ text }: { text: string }) {
  return (
    <div className="flex gap-2">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      <span>{text}</span>
    </div>
  );
}

function CapabilityCard({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
        {icon}
      </div>
      <h3 className="text-sm font-semibold leading-6">{title}</h3>
    </div>
  );
}

function ProcessCard({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl bg-white/10 p-5 backdrop-blur-sm">
      <p className="mb-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-semibold">
        {number}
      </p>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-primary-foreground/78">{children}</p>
    </div>
  );
}
