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
  component: DemoRequestPage,
});

function DemoRequestPage() {
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const submitDemoRequest = async (e: FormEvent) => {
    e.preventDefault();

    if (!name.trim() || !companyName.trim() || !email.trim()) {
      toast.error("Please complete your name, company and email.");
      return;
    }

    setBusy(true);

    try {
      const { error: dbError } = await supabase
        .from("demo_requests")
        .insert({
          name: name.trim(),
          company_name: companyName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          team_size: teamSize || null,
          message: message.trim() || null,
        });

      if (dbError) throw dbError;

      const { error: emailError } = await supabase.functions.invoke(
        "send-demo-request",
        {
          body: {
            name: name.trim(),
            companyName: companyName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            teamSize,
            message: message.trim(),
          },
        },
      );

      if (emailError) throw emailError;

      setSubmitted(true);

      toast.success("Demo request submitted");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Something went wrong";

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

              <CardTitle>Demo request received</CardTitle>

              <CardDescription>
                Thank you for your interest in StayOps. We will review your
                request and contact you shortly to arrange a demo and onboarding
                session.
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
      <div className="mx-auto max-w-5xl">
        <div className="mb-8">
          <Button asChild variant="ghost">
            <Link to="/">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to homepage
            </Link>
          </Button>
        </div>

        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div className="space-y-6">
            <div>
              <img
                src="/logo.png?v=2"
                alt="StayOps"
                className="mb-4 h-12 w-12 rounded-md object-contain"
              />

              <h1 className="text-4xl font-semibold tracking-tight">
                Request a StayOps demo
              </h1>

              <p className="mt-4 text-lg text-muted-foreground">
                Tell us a little about your hospitality operation and we will
                arrange a walkthrough of how StayOps can support your team.
              </p>
            </div>

            <div className="rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">What happens next?</h2>

              <div className="mt-4 space-y-3 text-sm text-muted-foreground">
                <Step text="We review your request." />
                <Step text="We arrange a short demo or introduction call." />
                <Step text="We help configure your workspace and onboarding." />
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">
                Built for hospitality operations
              </h2>

              <p className="mt-2 text-sm text-muted-foreground">
                StayOps is designed around real operational hospitality
                workflows including:
              </p>

              <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                <li>• In-house guest management</li>
                <li>• Daily checklists and inspections</li>
                <li>• Duty manager handovers</li>
                <li>• Department operations</li>
                <li>• Operational records and reporting</li>
              </ul>
            </div>
          </div>

          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle>Request demo</CardTitle>

              <CardDescription>
                Access is currently provided after a demo and onboarding
                session.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={submitDemoRequest} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Your name</Label>

                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Company / property name</Label>

                    <Input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Property name"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Email</Label>

                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Phone optional</Label>

                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Phone number"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Approximate team size</Label>

                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={teamSize}
                    onChange={(e) => setTeamSize(e.target.value)}
                  >
                    <option value="">Select team size</option>
                    <option value="1-10">1–10 staff</option>
                    <option value="11-25">11–25 staff</option>
                    <option value="26-50">26–50 staff</option>
                    <option value="51-100">51–100 staff</option>
                    <option value="100+">100+ staff</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label>Message optional</Label>

                  <Textarea
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell us about your current operational workflow, handovers, checklists or any pain points..."
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={busy}
                >
                  {busy ? "Submitting..." : "Request demo"}
                </Button>

                <p className="text-center text-xs text-muted-foreground">
                  We aim to respond to demo requests as soon as possible.
                </p>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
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