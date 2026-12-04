import { UserRole } from "@/types/backend";

export type SidebarNavGroup = "ledger" | "finance" | "alerts" | "settings";

export interface SidebarGroupMeta {
  id: SidebarNavGroup;
  label: string;
}

export const SIDEBAR_GROUPS: SidebarGroupMeta[] = [
  { id: "ledger", label: "Ledger" },
  { id: "finance", label: "Group & Finance" },
  { id: "alerts", label: "Logs & Alerts" },
  { id: "settings", label: "Settings" },
];

export interface SidebarNavItem {
  id: string;
  label: string;
  href: string;
  group: SidebarNavGroup;
  icon:
    | "LayoutDashboard"
    | "Sheet"
    | "PiggyBank"
    | "HandCoins"
    | "Users"
    | "Landmark"
    | "History"
    | "BookOpen"
    | "Bell"
    | "ServerCog"
    | "UserCircle";
  roles: UserRole[];
}

// Unified role-aware dashboard navigation (grouped cleanly, full group transparency + RBAC actions per page)
export const SIDEBAR_ITEMS: SidebarNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard",
    group: "ledger",
    icon: "LayoutDashboard",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "monthly-sheet",
    label: "Monthly Sheet",
    href: "/dashboard/monthly-sheet",
    group: "ledger",
    icon: "Sheet",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "deposits",
    label: "Deposits",
    href: "/dashboard/deposits",
    group: "ledger",
    icon: "PiggyBank",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "returns",
    label: "Returns",
    href: "/dashboard/returns",
    group: "ledger",
    icon: "HandCoins",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "accounts",
    label: "Accounts & Transfers",
    href: "/dashboard/accounts",
    group: "finance",
    icon: "Landmark",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "members",
    label: "Members",
    href: "/dashboard/members",
    group: "finance",
    icon: "Users",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "policies",
    label: "Policies & Rules",
    href: "/dashboard/policies",
    group: "finance",
    icon: "BookOpen",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "notifications",
    label: "Notifications",
    href: "/dashboard/notifications",
    group: "alerts",
    icon: "Bell",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "activity-logs",
    label: "Activity Log",
    href: "/dashboard/activity-logs",
    group: "alerts",
    icon: "History",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
  {
    id: "system",
    label: "System & Config",
    href: "/dashboard/system",
    group: "settings",
    icon: "ServerCog",
    roles: ["ADMIN"],
  },
  {
    id: "profile",
    label: "My Profile",
    href: "/dashboard/profile",
    group: "settings",
    icon: "UserCircle",
    roles: ["ADMIN", "CASHIER", "MEMBER"],
  },
];

export const WEBSITE_DETAILS = {
  SITE_NAME: "JomaJatra",
  SITE_SHORTNAME: "JomaJatra",
  SITE_ONLY_NAME: "JomaJatra",
  SITE_DESCRIPTION: "Group Savings & Money Management Ledger",
  SITE_DESC: "Money Management Ledger",
  SITE_DASHBOARD_TITLE: "JomaJatra — Ledger",
  SITE_DASHBOARD_SUBTITLE: "GROUP SAVINGS LEDGER",
  SITE_LOGO: "/joma-jatra.png",
  SITE_FAVICON: "/joma-jatra-icononly.png",
  AVATAR1: "/placeholder/avatar1.jpg",
  AVATAR2: "/placeholder/avatar2.jpg",
};

export const paginationLimit = 25;

export const NAV_LINKS = [{ name: "Home", href: "/" }];
