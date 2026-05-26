import {
  createFileRoute,
  Link,
  Navigate,
  Outlet,
  useRouter,
} from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { hasRole, useMembership } from "@/hooks/use-membership";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  BedDouble,
  Building2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Hotel,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ScrollText,
  Shield,
  Users2,
  X,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { session, loading, signOut } = useAuth();
  const { data: membership, isLoading: membershipLoading } = useMembership();
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  if (loading || membershipLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" />;
  }

  if (membership?.profile?.employment_status === "inactive") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Account deactivated</CardTitle>
            <CardDescription>
              Your StayOps account has been deactivated. Please contact your
              manager or StayOps support.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <Button
              className="w-full"
              onClick={async () => {
                await signOut();
                router.navigate({ to: "/login" });
              }}
            >
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleSignOut = async () => {
    await signOut();
    router.navigate({ to: "/login" });
  };

  return (
    <div className="min-h-screen bg-muted/20 print:bg-white">
      <div className="flex min-h-screen">
        <div className="print:hidden">
          <Sidebar
            collapsed={collapsed}
            setCollapsed={setCollapsed}
            onFeedback={() => setFeedbackOpen(true)}
          />
        </div>

        <div className="flex min-h-screen flex-1 flex-col">
          <div className="print:hidden">
            <Header
              mobileMenuOpen={mobileMenuOpen}
              setMobileMenuOpen={setMobileMenuOpen}
              onSignOut={handleSignOut}
              onFeedback={() => setFeedbackOpen(true)}
            />

            <MobileMenu
              open={mobileMenuOpen}
              setOpen={setMobileMenuOpen}
              onSignOut={handleSignOut}
              onFeedback={() => setFeedbackOpen(true)}
            />
          </div>

          <main className="flex-1 px-4 py-6 print:p-0 md:px-8 md:py-10">
            <div className="mx-auto max-w-6xl print:max-w-none">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      <FeedbackModal open={feedbackOpen} setOpen={setFeedbackOpen} />
    </div>
  );
}

function getNavItems({
  isPlatformAdmin,
  isCompanyAdmin,
  canViewHandover,
}: {
  isPlatformAdmin: boolean;
  isCompanyAdmin: boolean;
  canViewHandover: boolean;
}) {
  const items = [
    {
      to: "/dashboard",
      icon: <LayoutDashboard className="h-5 w-5" />,
      label: "Dashboard",
    },
    {
      to: "/in-house",
      icon: <Hotel className="h-5 w-5" />,
      label: "In-House Daily",
    },
    {
      to: "/forms",
      icon: <ClipboardList className="h-5 w-5" />,
      label: "Forms",
    },
    {
      to: "/submissions",
      icon: <ClipboardCheck className="h-5 w-5" />,
      label: "Submissions",
    },
    ...(canViewHandover
      ? [
          {
            to: "/handovers",
            icon: <ClipboardCheck className="h-5 w-5" />,
            label: "Handovers",
          },
        ]
      : []),
    {
      to: "/shift-notes",
      icon: <FileText className="h-5 w-5" />,
      label: "Shift Notes",
    },
    ...(isPlatformAdmin || isCompanyAdmin
      ? [
          {
            to: "/handovers/archived",
            icon: <ClipboardCheck className="h-5 w-5" />,
            label: "Archived Handovers",
          },
          {
            to: "/shift-notes/archived",
            icon: <FileText className="h-5 w-5" />,
            label: "Archived Notes",
          },
        ]
      : []),
    {
      to: "/rooms",
      icon: <BedDouble className="h-5 w-5" />,
      label: "Rooms",
    },
    {
      to: "/team",
      icon: <Users2 className="h-5 w-5" />,
      label: "Team",
    },
    {
      to: "/departments",
      icon: <Building2 className="h-5 w-5" />,
      label: "Departments",
    },
  ];

  if (isPlatformAdmin || isCompanyAdmin) {
    items.push({
      to: "/company/logs",
      icon: <ScrollText className="h-5 w-5" />,
      label: "Logs",
    });
  }

  if (isPlatformAdmin) {
    items.push({
      to: "/platform/companies",
      icon: <Shield className="h-5 w-5" />,
      label: "Platform",
    });
  }

  return items;
}

function userCanViewHandover(data: ReturnType<typeof useMembership>["data"]) {
  return (
    Boolean(data?.isPlatformAdmin) ||
    Boolean(data?.isCompanyAdmin) ||
    hasRole(data?.roles ?? [], "manager")
  );
}

function Header({
  mobileMenuOpen,
  setMobileMenuOpen,
  onSignOut,
  onFeedback,
}: {
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (value: boolean) => void;
  onSignOut: () => void;
  onFeedback: () => void;
}) {
  const { data } = useMembership();

  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="flex h-14 items-center justify-between px-4 md:px-8">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="md:hidden"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </Button>

          <div>
            <p className="text-sm font-medium">
              {data?.company?.name ?? "StayOps"}
            </p>

            <p className="hidden text-xs text-muted-foreground sm:block">
              Hospitality operations dashboard
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={onFeedback}>
            <MessageSquare className="mr-1 h-4 w-4" />
            <span className="hidden sm:inline">Feedback</span>
          </Button>

          <Button size="sm" variant="ghost" onClick={onSignOut}>
            <LogOut className="mr-1 h-4 w-4" />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}

function MobileMenu({
  open,
  setOpen,
  onSignOut,
  onFeedback,
}: {
  open: boolean;
  setOpen: (value: boolean) => void;
  onSignOut: () => void;
  onFeedback: () => void;
}) {
  const { data } = useMembership();

  if (!open) return null;

  const navItems = getNavItems({
    isPlatformAdmin: Boolean(data?.isPlatformAdmin),
    isCompanyAdmin: Boolean(data?.isCompanyAdmin),
    canViewHandover: userCanViewHandover(data),
  });

  return (
    <div className="fixed inset-0 z-30 md:hidden">
      <button
        type="button"
        aria-label="Close menu"
        className="absolute inset-0 bg-black/40"
        onClick={() => setOpen(false)}
      />

      <aside className="absolute left-0 top-0 h-full w-72 border-r bg-background shadow-xl">
        <div className="flex h-14 items-center justify-between border-b px-4">
          <Link
            to="/dashboard"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 font-semibold tracking-tight"
          >
            <img
              src="/logo.png?v=2"
              alt="StayOps"
              className="h-9 w-9 shrink-0 rounded-md object-contain"
            />

            <div className="leading-tight">
              <p className="text-base font-semibold tracking-tight">StayOps</p>

              {data?.company && (
                <p className="text-xs font-normal text-muted-foreground">
                  {data.company.name}
                </p>
              )}
            </div>
          </Link>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav className="space-y-1 p-3">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              activeProps={{
                className:
                  "flex items-center gap-3 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground",
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 space-y-2 border-t p-3">
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            onClick={() => {
              setOpen(false);
              onFeedback();
            }}
          >
            <MessageSquare className="mr-2 h-4 w-4" />
            Feedback
          </Button>

          <div className="space-y-1 px-1 text-xs text-muted-foreground">
            <Link
              to="/privacy"
              className="block hover:text-foreground hover:underline"
            >
              Privacy Policy
            </Link>

            <Link
              to="/terms"
              className="block hover:text-foreground hover:underline"
            >
              Terms & Conditions
            </Link>

            <Link
              to="/cookies"
              className="block hover:text-foreground hover:underline"
            >
              Cookie Policy
            </Link>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            onClick={onSignOut}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </div>
      </aside>
    </div>
  );
}

function Sidebar({
  collapsed,
  setCollapsed,
  onFeedback,
}: {
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
  onFeedback: () => void;
}) {
  const { data } = useMembership();

  const navItems = getNavItems({
    isPlatformAdmin: Boolean(data?.isPlatformAdmin),
    isCompanyAdmin: Boolean(data?.isCompanyAdmin),
    canViewHandover: userCanViewHandover(data),
  });

  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 border-r bg-background md:flex md:flex-col ${
        collapsed ? "w-20" : "w-64"
      }`}
    >
      <div className="flex h-14 items-center justify-between gap-2 border-b px-3">
        <Link
          to="/dashboard"
          className="flex min-w-0 items-center gap-2 font-semibold tracking-tight"
        >
          <img
            src="/logo.png?v=2"
            alt="StayOps"
            className="h-9 w-9 shrink-0 rounded-md object-contain"
          />

          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <p className="truncate text-base font-semibold tracking-tight">
                StayOps
              </p>

              {data?.company && (
                <p className="truncate text-xs font-normal text-muted-foreground">
                  {data.company.name}
                </p>
              )}
            </div>
          )}
        </Link>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="shrink-0"
          onClick={() => setCollapsed(!collapsed)}
        >
          <Menu className="h-4 w-4" />
        </Button>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => (
          <SidebarItem
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.label}
            collapsed={collapsed}
          />
        ))}
      </nav>

      <div className="space-y-3 border-t p-3">
        <Button
          type="button"
          variant="outline"
          className={`w-full ${
            collapsed ? "justify-center px-0" : "justify-start"
          }`}
          onClick={onFeedback}
        >
          <MessageSquare
            className={collapsed ? "h-4 w-4" : "mr-2 h-4 w-4"}
          />
          {!collapsed && "Feedback"}
        </Button>

        {!collapsed && (
          <div className="space-y-1 px-1 text-xs text-muted-foreground">
            <Link
              to="/privacy"
              className="block hover:text-foreground hover:underline"
            >
              Privacy Policy
            </Link>

            <Link
              to="/terms"
              className="block hover:text-foreground hover:underline"
            >
              Terms & Conditions
            </Link>

            <Link
              to="/cookies"
              className="block hover:text-foreground hover:underline"
            >
              Cookie Policy
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}

function SidebarItem({
  to,
  icon,
  label,
  collapsed,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  collapsed: boolean;
}) {
  return (
    <Link
      to={to}
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground ${
        collapsed ? "justify-center" : ""
      }`}
      activeProps={{
        className: `flex items-center gap-3 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground ${
          collapsed ? "justify-center" : ""
        }`,
      }}
    >
      <span className="shrink-0">{icon}</span>
      {!collapsed && <span>{label}</span>}
    </Link>
  );
}

function FeedbackModal({
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (value: boolean) => void;
}) {
  const { data } = useMembership();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const submitFeedback = async (e: FormEvent) => {
    e.preventDefault();

    if (message.trim().length < 5) {
      toast.error("Please enter a little more detail.");
      return;
    }

    setBusy(true);

    try {
      const { error } = await supabase.functions.invoke("send-feedback", {
        body: {
          message: message.trim(),
          pageUrl: window.location.href,
          companyId: data?.company?.id ?? null,
          companyName: data?.company?.name ?? null,
          userName: data?.profile?.full_name ?? null,
          userEmail: data?.profile?.email ?? null,
        },
      });

      if (error) throw error;

      toast.success("Feedback sent. Thank you.");
      setMessage("");
      setOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 print:hidden">
      <button
        type="button"
        aria-label="Close feedback"
        className="absolute inset-0 bg-black/40"
        onClick={() => setOpen(false)}
      />

      <div className="relative w-full max-w-lg rounded-xl border bg-background p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Send feedback</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Report a bug, suggest an improvement, or tell us what could work
              better.
            </p>
          </div>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={submitFeedback} className="space-y-4">
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={6}
            placeholder="Write your feedback here..."
          />

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={busy}>
              {busy ? "Sending..." : "Send feedback"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}