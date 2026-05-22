import {
  createFileRoute,
  Link,
  Navigate,
  Outlet,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useMembership } from "@/hooks/use-membership";
import { Button } from "@/components/ui/button";
import {
  BedDouble,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Hotel,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  Users2,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { session, loading, signOut } = useAuth();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" />;
  }

  return (
    <div className="min-h-screen bg-muted/20 print:bg-white">
      <div className="flex min-h-screen">
        <div className="print:hidden">
          <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
        </div>

        <div className="flex min-h-screen flex-1 flex-col">
          <div className="print:hidden">
            <Header
              mobileMenuOpen={mobileMenuOpen}
              setMobileMenuOpen={setMobileMenuOpen}
              onSignOut={async () => {
                await signOut();
                router.navigate({ to: "/login" });
              }}
            />

            <MobileMenu
              open={mobileMenuOpen}
              setOpen={setMobileMenuOpen}
              onSignOut={async () => {
                await signOut();
                router.navigate({ to: "/login" });
              }}
            />
          </div>

          <main className="flex-1 px-4 py-6 print:p-0 md:px-8 md:py-10">
            <div className="mx-auto max-w-6xl print:max-w-none">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

function getNavItems() {
  return [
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
    {
      to: "/handovers",
      icon: <ClipboardCheck className="h-5 w-5" />,
      label: "Handovers",
    },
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
}

function Header({
  mobileMenuOpen,
  setMobileMenuOpen,
  onSignOut,
}: {
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (value: boolean) => void;
  onSignOut: () => void;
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

        <Button size="sm" variant="ghost" onClick={onSignOut}>
          <LogOut className="mr-1 h-4 w-4" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </div>
    </header>
  );
}

function MobileMenu({
  open,
  setOpen,
  onSignOut,
}: {
  open: boolean;
  setOpen: (value: boolean) => void;
  onSignOut: () => void;
}) {
  const { data } = useMembership();

  if (!open) return null;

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
          {getNavItems().map((item) => (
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

        <div className="absolute bottom-0 left-0 right-0 border-t p-3">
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
}: {
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
}) {
  const { data } = useMembership();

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
        {getNavItems().map((item) => (
          <SidebarItem
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.label}
            collapsed={collapsed}
          />
        ))}
      </nav>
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
  icon: React.ReactNode;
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