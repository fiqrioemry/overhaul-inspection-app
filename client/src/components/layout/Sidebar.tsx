// src/components/layout/Sidebar.tsx
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Database,
  AlertTriangle,
  FileText,
  ClipboardCheck,
  Bell,
  Users,
  ChevronDown,
  ChevronRight,
  Settings,
  BookOpen,
  Building2,
  Layers,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth.store";
import { PERMISSIONS } from "@/constants/permission.constant";
import { ROUTES } from "@/constants/route.constant";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

interface NavGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permissions: string[];
  children: NavItem[];
}

const mainNav: NavItem[] = [
  { label: "Dashboard", to: ROUTES.DASHBOARD, icon: LayoutDashboard, permission: PERMISSIONS.DASHBOARD_READ },
  { label: "Tanks", to: ROUTES.TANKS, icon: Database, permission: PERMISSIONS.TANK_READ },
  { label: "Findings", to: ROUTES.FINDINGS, icon: AlertTriangle, permission: PERMISSIONS.FINDING_READ },
  { label: "Daily Reports", to: ROUTES.DAILY_REPORTS, icon: FileText, permission: PERMISSIONS.DAILY_REPORT_READ },
  { label: "Inspection Requests", to: ROUTES.INSPECTION_REQUESTS, icon: ClipboardCheck, permission: PERMISSIONS.INSPECTION_REQUEST_READ },
  { label: "Notifications", to: ROUTES.NOTIFICATIONS, icon: Bell, permission: PERMISSIONS.NOTIFICATION_READ },
];

const masterDataGroup: NavGroup = {
  label: "Master Data",
  icon: Settings,
  permissions: [
    PERMISSIONS.MASTER_PROCESS_READ,
    PERMISSIONS.ACCEPTANCE_CRITERIA_READ,
    PERMISSIONS.REFERENCE_DOCUMENT_READ,
    PERMISSIONS.COMPANY_READ,
  ],
  children: [
    { label: "Process Templates", to: ROUTES.MASTER_PROCESS, icon: Layers, permission: PERMISSIONS.MASTER_PROCESS_READ },
    { label: "Acceptance Criteria", to: ROUTES.MASTER_CRITERIA, icon: BookOpen, permission: PERMISSIONS.ACCEPTANCE_CRITERIA_READ },
    { label: "Reference Documents", to: ROUTES.MASTER_REFERENCE_DOCS, icon: FileText, permission: PERMISSIONS.REFERENCE_DOCUMENT_READ },
    { label: "Companies", to: ROUTES.MASTER_COMPANIES, icon: Building2, permission: PERMISSIONS.COMPANY_READ },
  ],
};

const adminNav: NavItem[] = [
  { label: "User Management", to: ROUTES.USERS, icon: Users, permission: PERMISSIONS.USER_READ },
];

/** Label that stays in the DOM (for screen readers) and fades out on the icon-only rail. */
function NavLabel({ collapsed, className, children }: { collapsed: boolean; className?: string; children: React.ReactNode }) {
  return <span className={cn("truncate transition-opacity duration-200", collapsed ? "opacity-0" : "opacity-100", className)}>{children}</span>;
}

// Padding is identical in both states so icons do not move while the sidebar expands.
const navItemClass = "flex h-9 items-center gap-3 overflow-hidden whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors";
const navItemIdleClass = "text-muted-foreground hover:bg-muted hover:text-foreground";

function NavItemLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === ROUTES.DASHBOARD}
      className={({ isActive }) => cn(navItemClass, isActive ? "bg-primary text-primary-foreground" : navItemIdleClass)}
    >
      <item.icon className="size-4 shrink-0" />
      <NavLabel collapsed={collapsed}>{item.label}</NavLabel>
    </NavLink>
  );
}

function MasterDataGroup({ group, collapsed }: { group: NavGroup; collapsed: boolean }) {
  const canAny = useAuthStore((s) => s.canAny);
  const can = useAuthStore((s) => s.can);
  const { pathname } = useLocation();
  const hasActiveChild = group.children.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`));
  const [expanded, setExpanded] = useState(hasActiveChild);

  if (!canAny(group.permissions)) return null;

  const visibleChildren = group.children.filter((c) => !c.permission || can(c.permission));

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((p) => !p)}
        aria-expanded={expanded}
        className={cn(navItemClass, "w-full", !expanded && hasActiveChild ? "bg-primary/10 text-primary" : navItemIdleClass)}
      >
        <group.icon className="size-4 shrink-0" />
        <NavLabel collapsed={collapsed} className="flex-1 text-left">
          {group.label}
        </NavLabel>
        {!collapsed && (expanded ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />)}
      </button>

      {expanded && (
        <div className={cn("mt-1 space-y-1 border-l transition-[margin,padding] duration-200", collapsed ? "ml-0 border-transparent pl-0" : "ml-4 pl-3")}>
          {visibleChildren.map((child) => (
            <NavItemLink key={child.to} item={child} collapsed={collapsed} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar() {
  const can = useAuthStore((s) => s.can);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Icon-only rail by default; expands on mouse hover or keyboard focus.
  const collapsed = !hovered && !focused;

  return (
    // The wrapper reserves the rail width, so the expanded sidebar overlays the content instead of pushing it.
    <div className="relative z-40 w-16 shrink-0">
      <aside
        // Touch pointers are ignored: a tap navigates without leaving the sidebar stuck open.
        onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={(e) => e.target.matches(":focus-visible") && setFocused(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
        className={cn(
          "absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r bg-background transition-[width,box-shadow] duration-200",
          collapsed ? "w-16" : "w-60 shadow-xl",
        )}
      >
        {/* Logo */}
        <div className="flex h-14 shrink-0 items-center whitespace-nowrap border-b pl-[1.375rem]">
          <span className="font-bold text-lg tracking-tight">
            {collapsed ? "O" : "Overhaul"}
            <span className="text-primary">.</span>
          </span>
        </div>

        {/* Nav */}
        <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-3 py-4 [scrollbar-width:none]">
          {mainNav.map((item) => {
            if (item.permission && !can(item.permission)) return null;
            return <NavItemLink key={item.to} item={item} collapsed={collapsed} />;
          })}

          <div className="my-2 border-t" />

          <MasterDataGroup group={masterDataGroup} collapsed={collapsed} />

          <div className="my-2 border-t" />

          {adminNav.map((item) => {
            if (item.permission && !can(item.permission)) return null;
            return <NavItemLink key={item.to} item={item} collapsed={collapsed} />;
          })}
        </nav>
      </aside>
    </div>
  );
}
