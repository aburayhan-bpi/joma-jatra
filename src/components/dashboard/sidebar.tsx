"use client";

import StatusPill from "@/components/shared/StatusPill";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import {
  SIDEBAR_GROUPS,
  SIDEBAR_ITEMS,
  SidebarNavItem,
} from "@/lib/constants";
import { useGetDashboardSummaryQuery } from "@/redux/api/dashboard/dashboardApi";
import { selectUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hook";
import {
  Bell,
  BookOpen,
  HandCoins,
  History,
  Landmark,
  LayoutDashboard,
  PiggyBank,
  ServerCog,
  Sheet,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { LogoutButton } from "./LogoutButton";

interface SidebarProps {
  isOpen: boolean;
  isCollapsed: boolean;
  onClose: () => void;
}

const iconMap: Record<SidebarNavItem["icon"], React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="w-4 h-4 shrink-0" />,
  Sheet: <Sheet className="w-4 h-4 shrink-0" />,
  PiggyBank: <PiggyBank className="w-4 h-4 shrink-0" />,
  HandCoins: <HandCoins className="w-4 h-4 shrink-0" />,
  Users: <Users className="w-4 h-4 shrink-0" />,
  Landmark: <Landmark className="w-4 h-4 shrink-0" />,
  History: <History className="w-4 h-4 shrink-0" />,
  BookOpen: <BookOpen className="w-4 h-4 shrink-0" />,
  Bell: <Bell className="w-4 h-4 shrink-0" />,
  ServerCog: <ServerCog className="w-4 h-4 shrink-0" />,
  UserCircle: <UserCircle className="w-4 h-4 shrink-0" />,
};

export function Sidebar({ isOpen, isCollapsed, onClose }: SidebarProps) {
  const pathname = usePathname();
  const user = useAppSelector(selectUser);
  const { siteConfig } = useSiteConfig();
  const isManager = user?.role === "ADMIN" || user?.role === "CASHIER";
  // Mobile slide-over drawer always shows full labels & profile even if desktop sidebar was collapsed
  const effectiveCollapsed = isCollapsed && !isOpen;

  // Reuse cached dashboard summary counts for subtle manager pending badges (zero extra fetch when Header is mounted)
  const { data: summaryRes } = useGetDashboardSummaryQuery(undefined, {
    skip: !isManager,
  });

  const pendingCounts: Record<string, number> = isManager
    ? {
        deposits: summaryRes?.data?.counts?.pendingDepositsCount || 0,
        returns: summaryRes?.data?.counts?.pendingReturnsCount || 0,
      }
    : {};

  // Filter sidebar links by the authenticated user's role (strict MEMBER fallback while loading/transient error)
  const effectiveRole = user?.role || "MEMBER";
  const visibleItems = SIDEBAR_ITEMS.filter((item) =>
    item.roles.includes(effectiveRole),
  );
  const groupedSections = SIDEBAR_GROUPS.map((group) => ({
    ...group,
    items: visibleItems.filter((item) => item.group === group.id),
  })).filter((section) => section.items.length > 0);

  const isNavItemActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      {/* Mobile backdrop overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-foreground/20 backdrop-blur-[1px] lg:hidden z-30"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed left-0 top-0 h-screen h-dvh w-56 bg-sidebar border-r border-sidebar-border transition-all duration-200 z-40 lg:sticky lg:top-0 lg:z-0 lg:shrink-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${effectiveCollapsed ? "lg:w-[68px]" : "lg:w-56"}`}
      >
        <div className="flex flex-col h-full">
          {/* Brand Logo Header */}
          <div className="h-16 flex items-center justify-between px-3.5 border-b border-sidebar-border shrink-0">
            <Link
              href="/dashboard"
              onClick={onClose}
              className={`flex items-center cursor-pointer ${
                effectiveCollapsed ? "lg:justify-center lg:w-full" : ""
              }`}
            >
              {effectiveCollapsed ? (
                <Image
                  src={siteConfig.iconLogoUrl}
                  alt={siteConfig.shortName}
                  width={34}
                  height={34}
                  draggable={false}
                  unoptimized={siteConfig.iconLogoUrl.startsWith("http")}
                  className="h-8 w-8 object-contain"
                />
              ) : (
                <Image
                  src={siteConfig.logoUrl}
                  alt={siteConfig.siteName}
                  width={126}
                  height={40}
                  draggable={false}
                  unoptimized={siteConfig.logoUrl.startsWith("http")}
                  className="h-8 w-auto object-contain"
                />
              )}
            </Link>

            <button
              type="button"
              onClick={onClose}
              className="lg:hidden p-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Grouped Navigation Links */}
          <nav
            aria-label="Sidebar navigation"
            className="flex-1 overflow-y-auto px-2 py-2.5"
          >
            {groupedSections.map((section, sectionIndex) => (
              <div
                key={section.id}
                className={sectionIndex > 0 ? "mt-2.5" : undefined}
              >
                {sectionIndex > 0 && effectiveCollapsed && (
                  <div
                    className="hidden lg:block mx-2 mb-1.5 border-t border-sidebar-border/80"
                    aria-hidden="true"
                  />
                )}

                {!effectiveCollapsed && (
                  <p className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] leading-tight text-muted-foreground/80 select-none">
                    {section.label}
                  </p>
                )}

                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = isNavItemActive(item.href);
                    const pendingCount = pendingCounts[item.id] || 0;
                    const badgeLabel =
                      pendingCount > 99 ? "99+" : String(pendingCount);
                    const collapsedTitle =
                      pendingCount > 0
                        ? `${item.label} (${pendingCount} pending)`
                        : item.label;

                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        prefetch={item.group === "ledger" ? undefined : false}
                        onClick={onClose}
                        title={effectiveCollapsed ? collapsedTitle : undefined}
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded text-[13px] leading-5 font-medium transition-colors cursor-pointer ${
                          active
                            ? "bg-sidebar-primary text-sidebar-primary-foreground"
                            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                        } ${effectiveCollapsed ? "lg:justify-center lg:px-2" : ""}`}
                      >
                        <span className="relative inline-flex items-center justify-center shrink-0">
                          {iconMap[item.icon]}
                          {effectiveCollapsed && pendingCount > 0 && (
                            <span
                              className="hidden lg:block absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-sidebar"
                              aria-label={`${pendingCount} pending`}
                            />
                          )}
                        </span>

                        {!effectiveCollapsed && (
                          <span className="truncate flex-1">{item.label}</span>
                        )}

                        {!effectiveCollapsed && pendingCount > 0 && (
                          <span
                            className={`ml-auto min-w-[20px] h-[18px] px-1.5 rounded-full text-[10px] font-semibold tabular-nums inline-flex items-center justify-center shrink-0 ${
                              active
                                ? "bg-white/20 text-sidebar-primary-foreground border border-white/25"
                                : "bg-amber-100 text-amber-800 border border-amber-200/80"
                            }`}
                            aria-label={`${pendingCount} pending`}
                          >
                            {badgeLabel}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Clickable Profile Card + Logout */}
          <div className="p-2 border-t border-sidebar-border space-y-1.5 shrink-0">
            {!effectiveCollapsed && user && (
              <Link
                href="/dashboard/profile"
                onClick={onClose}
                title="Open My Profile"
                className="px-2.5 py-1.5 rounded bg-background border border-border hover:border-primary/35 hover:bg-muted/40 transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <p
                    className="text-xs font-medium text-foreground truncate"
                    title={user.name}
                  >
                    {user.name}
                  </p>
                  <p
                    className="text-[11px] text-muted-foreground truncate"
                    title={user.email}
                  >
                    {user.email}
                  </p>
                </div>
                <StatusPill status={user.role} />
              </Link>
            )}
            <LogoutButton isCollapsed={effectiveCollapsed} />
          </div>
        </div>
      </aside>
    </>
  );
}
