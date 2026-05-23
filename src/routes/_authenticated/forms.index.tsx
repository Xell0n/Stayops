import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/forms/")({
  component: FormsPage,
});

interface FormRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  created_at: string;
  department_id: string | null;
  departments?: {
    name: string;
  } | null;
}

interface Department {
  id: string;
  name: string;
}

function FormsPage() {
  const { data: membership } = useMembership();
  const companyId = membership?.company?.id;
  const qc = useQueryClient();

  const canManageForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
    "manager",
  );

  const canDeleteForms = hasRole(
    membership?.roles ?? [],
    "platform_admin",
    "company_admin",
  );

  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["departments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", companyId!)
        .order("name");

      if (error) throw error;
      return data;
    },
  });

  const { data: forms = [], isLoading } = useQuery<FormRow[]>({
    queryKey: ["forms", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("forms")
        .select(`
          id,
          title,
          description,
          status,
          created_at,
          department_id,
          departments (
            name
          )
        `)
        .eq("company_id", companyId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data;
    },
  });

  const filteredForms = useMemo(() => {
    const q = search.trim().toLowerCase();

    return forms.filter((form) => {
      const matchesSearch =
        !q ||
        form.title.toLowerCase().includes(q) ||
        form.description?.toLowerCase().includes(q) ||
        form.departments?.name?.toLowerCase().includes(q);

      const matchesDepartment =
        departmentFilter === "all" ||
        (departmentFilter === "none" && !form.department_id) ||
        form.department_id === departmentFilter;

      const matchesStatus =
        statusFilter === "all" || form.status === statusFilter;

      return matchesSearch && matchesDepartment && matchesStatus;
    });
  }, [forms, search, departmentFilter, statusFilter]);

  const updateFormStatus = async (formId: string, status: string) => {
    const { error } = await supabase
      .from("forms")
      .update({ status })
      .eq("id", formId);

    if (error) {
      toast.error(error.message);
      return;
    }

    await qc.invalidateQueries({ queryKey: ["forms", companyId] });
    toast.success(status === "archived" ? "Form archived" : "Form restored");
  };

  const deleteForm = async (form: FormRow) => {
    if (!companyId) {
      toast.error("Missing company");
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete "${form.title}"?\n\nThis only works if the form has no submissions.\n\nArchived forms with submissions should not be deleted.`,
    );

    if (!confirmed) return;

    try {
      const { data, error } = await supabase.functions.invoke("delete-form", {
        body: {
          formId: form.id,
          companyId,
        },
      });

      if (error) throw error;

      if (data?.error) {
        throw new Error(data.error);
      }

      await qc.invalidateQueries({ queryKey: ["forms", companyId] });
      toast.success("Form permanently deleted");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete form";
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-6">
      {/* keep the rest of your JSX exactly as it was */}
    </div>
  );
}