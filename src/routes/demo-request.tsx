import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/demo-request")({
  component: DiscoveryCallPage,
});

const moduleOptions = [
  "Housekeeping",
  "Maintenance",
  "Digital forms and checklists",
  "Daily operations",
  "Shift handovers",
  "Staff communication",
  "Contractors and visitors",
  "Compliance records",
  "Dashboards and reports",
  "Audit logs",
  "PDF generation",
  "Notifications",
  "Microsoft 365 authentication",
  "SharePoint document management",
  "Bespoke workflows",
];

function DiscoveryCallPage() {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [siteCount, setSiteCount] = useState("");
  const [staffCount, setStaffCount] = useState("");
  const [challenges, setChallenges] = useState("");
  const [processes, setProcesses] = useState("");
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [usesMicrosoft365, setUsesMicrosoft365] = useState("");
  const [needsSharePoint, setNeedsSharePoint] = useState("");
  const [existingSystems, setExistingSystems] = useState("");
  const [timeline, setTimeline] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggleModule = (module: string) => {
    setSelectedModules((current) =>
      current.includes(module)
        ? current.filter((item) => item !== module)
        : [...current, module],
    );
  };

  const submitDiscoveryRequest = async (e: FormEvent) => {
    e.preventDefault();

    if (!name.trim() || !businessName.trim() || !email.trim()) {
      toast.error("Please complete your name, business name and work email.");
      return;
    }

    setBusy(true);

    const message = [
      `Business type: ${businessType || "Not provided"}`,
      `Number of properties or sites: ${siteCount || "Not provided"}`,
      `Approximate staff count: ${staffCount || "Not provided"}`,
      `Current operational challenges: ${challenges || "Not provided"}`,
      `Processes to digitise: ${processes || "Not provided"}`,
      `Modules or capabilities of interest: ${
        selectedModules.length > 0 ? selectedModules.join(", ") : "Not provided"
      }`,
      `Uses Microsoft 365: ${usesMicrosoft365 || "Not provided"}`,
      `SharePoint may be required: ${needsSharePoint || "Not provided"}`,
      `Existing systems to work alongside: ${existingSystems || "Not provided"}`,
      `Desired project timeline: ${timeline || "Not provided"}`,
      `Indicative budget range: ${budgetRange || "Not provided"}`,
      `Additional information: ${additionalInfo || "Not provided"}`,
    ].join("\n\n");

    try {
      const { error: dbError } = await supabase.from("demo_requests").insert({
        name: name.trim(),
        company_name: businessName.trim(),
        email: email.trim().toLowerCase(),
        phone: null,
        team_size: staffCount || null,
        message,
      });

      if (dbError) throw dbError;

      const { error: emailError } = await supabase.functions.invoke("send-demo-request", {
        body: {
          name: name.trim(),
          companyName: businessName.trim(),
          email: email.trim().toLowerCase(),
          phone: "",
          teamSize: staffCount,
          message,
        },
      });

      if (emailError) throw emailError;

      setSubmitted(true);
      toast.success("Discovery enquiry submitted");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <main className="min-h-screen bg-background px-4 py-10">
        <div className="mx-auto max-w-xl">
          <Card>
            <CardHeader className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <CardTitle>Discovery enquiry received</CardTitle>

              <CardDescription>
                Thank you for your interest in StayOps. We will review your enquiry and then
                contact you to arrange a suitable discovery conversation if the project looks like a
                good fit.
              </CardDescription>
            </CardHeader>

            <CardContent className="flex justify-center">
              <Button asChild variant="outline">
                <Link to="/">Back to homepage</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8">
          <Button asChild variant="ghost">
            <Link to="/">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to homepage
            </Link>
          </Button>
        </div>

        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div className="space-y-6">
            <div>
              <img
                src="/logo.png?v=2"
                alt="StayOps"
                className="mb-4 h-12 w-12 rounded-md object-contain"
              />

              <h1 className="text-4xl font-semibold tracking-tight">
                Book a Discovery Call
              </h1>

              <p className="mt-4 text-lg leading-8 text-muted-foreground">
                Tell us about your hospitality business, current workflows and the platform you
                want to create. We review every enquiry before arranging a discovery conversation.
              </p>
            </div>

            <div className="rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">What happens next?</h2>

              <div className="mt-4 space-y-3 text-sm text-muted-foreground">
                <Step text="We review your enquiry and the likely project scope." />
                <Step text="If there is a fit, we arrange a discovery conversation." />
                <Step text="After discovery, we scope the implementation and provide a tailored proposal." />
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">Typical starting point</h2>

              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Bespoke hospitality platforms typically start from £5,000. Final pricing depends on
                requirements, customisation, integrations, deployment arrangements and
                implementation scope.
              </p>
            </div>
          </div>

          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle>Project enquiry</CardTitle>

              <CardDescription>
                Required fields are limited to your name, work email and business name. More detail
                helps us prepare for the conversation.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={submitDiscoveryRequest} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Name" required>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                    />
                  </Field>

                  <Field label="Work email" required>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@business.com"
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Business name" required>
                    <Input
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Hotel, resort or business name"
                    />
                  </Field>

                  <Field label="Business type">
                    <Input
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      placeholder="Hotel, resort, serviced apartments..."
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Number of properties or sites">
                    <Input
                      value={siteCount}
                      onChange={(e) => setSiteCount(e.target.value)}
                      placeholder="1, 2-5, 6+..."
                    />
                  </Field>

                  <Field label="Approximate staff count">
                    <select
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={staffCount}
                      onChange={(e) => setStaffCount(e.target.value)}
                    >
                      <option value="">Select staff count</option>
                      <option value="1-10">1-10 staff</option>
                      <option value="11-25">11-25 staff</option>
                      <option value="26-50">26-50 staff</option>
                      <option value="51-100">51-100 staff</option>
                      <option value="100+">100+ staff</option>
                    </select>
                  </Field>
                </div>

                <Field label="Current operational challenges">
                  <Textarea
                    rows={4}
                    value={challenges}
                    onChange={(e) => setChallenges(e.target.value)}
                    placeholder="Where are records, tasks, forms or communication difficult today?"
                  />
                </Field>

                <Field label="Processes you would like to digitise">
                  <Textarea
                    rows={4}
                    value={processes}
                    onChange={(e) => setProcesses(e.target.value)}
                    placeholder="Housekeeping checks, maintenance, handovers, compliance records..."
                  />
                </Field>

                <div className="space-y-2">
                  <Label>Modules or capabilities of interest</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {moduleOptions.map((module) => (
                      <label
                        key={module}
                        className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4"
                          checked={selectedModules.includes(module)}
                          onChange={() => toggleModule(module)}
                        />
                        <span>{module}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Do you use Microsoft 365?">
                    <select
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={usesMicrosoft365}
                      onChange={(e) => setUsesMicrosoft365(e.target.value)}
                    >
                      <option value="">Select an option</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                      <option value="Not sure">Not sure</option>
                    </select>
                  </Field>

                  <Field label="May SharePoint be required?">
                    <select
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={needsSharePoint}
                      onChange={(e) => setNeedsSharePoint(e.target.value)}
                    >
                      <option value="">Select an option</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                      <option value="Not sure">Not sure</option>
                    </select>
                  </Field>
                </div>

                <Field label="Existing systems the platform may need to work alongside">
                  <Textarea
                    rows={3}
                    value={existingSystems}
                    onChange={(e) => setExistingSystems(e.target.value)}
                    placeholder="PMS, document storage, staff scheduling tools or other systems..."
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Desired project timeline">
                    <Input
                      value={timeline}
                      onChange={(e) => setTimeline(e.target.value)}
                      placeholder="As soon as possible, this quarter..."
                    />
                  </Field>

                  <Field label="Indicative budget range">
                    <select
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={budgetRange}
                      onChange={(e) => setBudgetRange(e.target.value)}
                    >
                      <option value="">Select budget range</option>
                      <option value="£5,000-£7,500">£5,000-£7,500</option>
                      <option value="£7,500-£10,000">£7,500-£10,000</option>
                      <option value="£10,000-£20,000">£10,000-£20,000</option>
                      <option value="£20,000+">£20,000+</option>
                      <option value="Not sure yet">Not sure yet</option>
                    </select>
                  </Field>
                </div>

                <Field label="Additional information">
                  <Textarea
                    rows={4}
                    value={additionalInfo}
                    onChange={(e) => setAdditionalInfo(e.target.value)}
                    placeholder="Anything else useful for us to know before discovery."
                  />
                </Field>

                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? "Submitting..." : "Submit Discovery Enquiry"}
                </Button>

                <p className="text-center text-xs text-muted-foreground">
                  We review enquiries before arranging a discovery conversation.
                </p>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
    </div>
  );
}

function Step({ text }: { text: string }) {
  return (
    <div className="flex gap-3">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      <p>{text}</p>
    </div>
  );
}
