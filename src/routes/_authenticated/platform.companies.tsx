import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/platform/companies")({
  component: PlatformCompaniesPage,
});

interface Company {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

function PlatformCompaniesPage() {
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);

  const isPlatformAdmin = Boolean(membership?.isPlatformAdmin);

  const { data: companies = [], isLoading } = useQuery<Company[]>({
    queryKey: ["platform-companies"],
    enabled: isPlatformAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("id, name, slug, created_at")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
  });

  if (membershipLoading) {
    return <div className="text-muted-foreground">Loading…</div>;
  }

  if (!isPlatformAdmin) {
    return <Navigate to="/dashboard" />;
  }

  const createCompany = async (e: FormEvent) => {
    e.preventDefault();

    if (name.trim().length < 2) {
      toast.error("Company name is too short");
      return;
    }

    if (slug.trim().length < 2) {
      toast.error("Company slug is too short");
      return;
    }

    setBusy(true);

    try {
      const cleanSlug = slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");

      const { error } = await supabase.from("companies").insert({
        name: name.trim(),
        slug: cleanSlug,
      });

      if (error) throw error;

      setName("");
      setSlug("");

      await qc.invalidateQueries({ queryKey: ["platform-companies"] });

      toast.success("Company created");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Platform Companies
        </h1>

        <p className="text-sm text-muted-foreground">
          Create and manage StayOps customer workspaces.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Create company</CardTitle>
          <CardDescription>
            Only platform admins can create new customer companies.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={createCompany} className="space-y-4">
            <div className="space-y-2">
              <Label>Company name</Label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);

                  if (!slug) {
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, ""),
                    );
                  }
                }}
                placeholder="Louma Farm and Retreat"
              />
            </div>

            <div className="space-y-2">
              <Label>Company slug</Label>
              <Input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="louma"
              />
              <p className="text-xs text-muted-foreground">
                Used later for URLs like louma.stayops.co.uk.
              </p>
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? "Creating..." : "Create company"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Companies</CardTitle>
          <CardDescription>
            Existing customer workspaces in StayOps.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading companies...</p>
          ) : companies.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="font-medium">No companies yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Create your first company workspace above.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {companies.map((company) => (
                <div
                  key={company.id}
                  className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-semibold">{company.name}</p>
                    <p className="text-sm text-muted-foreground">
                      Slug: {company.slug}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Created: {new Date(company.created_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-sm text-muted-foreground">
                    {company.slug}.stayops.co.uk
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}