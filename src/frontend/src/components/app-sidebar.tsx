"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronsUpDown, LogOut } from "lucide-react";
import {
  PRIMARY_NAV_ITEMS,
  isNavItemActive,
  visibleSecondaryNavItems,
  type AppNavItem,
} from "@/components/app-navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { signOut, useSession } from "@/lib/auth-client";
import { clearLedgerQueryCache } from "@/lib/query-keys";
import { Hint } from "@/components/hint";

/** Views of the Wealth page, listed under it in the sidebar. */
const WEALTH_VIEWS = [
  { view: null, labelKey: "portfolio" },
  { view: "accounts", labelKey: "accounts" },
  { view: "pension", labelKey: "pension" },
] as const;

/** Tablets start on the icon rail so content keeps its room. */
const TABLET_QUERY = "(min-width: 768px) and (max-width: 1023px)";

/**
 * Collapsible left navigation: every page is one click away, grouped into the
 * daily views and the workspace tools. Collapses to an icon rail on desktop
 * and becomes a sheet below md.
 */
export function AppSidebar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const view = useSearchParams().get("view");
  const wealthView = view === "accounts" || view === "pension" ? view : null;
  const { setOpen, setOpenMobile, isMobile } = useSidebar();
  const secondary = visibleSecondaryNavItems(session?.user.role);
  const tools = secondary.filter((item) => item.href !== "/settings" && !item.adminOnly);
  const footer = secondary.filter((item) => item.href === "/settings" || item.adminOnly);
  const email = session?.user.email ?? "";
  const initials =
    (session?.user.name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("") ||
    email.match(/[a-z]/i)?.[0] ||
    "?";

  useEffect(() => {
    // Only until the user picks a state: the toggle stores it in the sidebar_state cookie.
    if (!document.cookie.includes("sidebar_state=") && window.matchMedia(TABLET_QUERY).matches) {
      setOpen(false);
    }
  }, [setOpen]);

  // Close the phone sheet once a destination is picked.
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [pathname, wealthView, isMobile, setOpenMobile]);

  async function handleSignOut() {
    await signOut();
    clearLedgerQueryCache(queryClient);
    router.replace("/login");
  }

  const item = (entry: AppNavItem) => {
    const active = isNavItemActive(pathname, entry.href);
    const label = t(entry.labelKey);
    return (
      <SidebarMenuItem key={entry.href}>
        <SidebarMenuButton
          render={<Link href={entry.href} aria-current={active ? "page" : undefined} />}
          isActive={active}
          tooltip={label}
        >
          <entry.icon />
          <span>{label}</span>
        </SidebarMenuButton>
        {entry.href === "/investments" ? (
          <SidebarMenuSub>
            {WEALTH_VIEWS.map((sub) => {
              const current = active && wealthView === sub.view;
              return (
                <SidebarMenuSubItem key={sub.labelKey}>
                  <SidebarMenuSubButton
                    render={
                      <Link
                        href={sub.view ? `/investments?view=${sub.view}` : "/investments"}
                        aria-current={current ? "page" : undefined}
                      />
                    }
                    isActive={current}
                  >
                    <span>{t(sub.labelKey)}</span>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        ) : null}
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" aria-label="Ledgerly" />}>
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md">
                <Image src="/icons/icon-192.png" alt="" width={192} height={192} priority unoptimized className="size-full object-cover" />
              </span>
              <span className="truncate text-base font-semibold tracking-tight">Ledgerly</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t("primary")}</SidebarGroupLabel>
          <SidebarMenu>{PRIMARY_NAV_ITEMS.map(item)}</SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>{t("workspace")}</SidebarGroupLabel>
          <SidebarMenu>{tools.map(item)}</SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {footer.map(item)}
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}
              >
                {/* Brand-green avatar with the user's initials (name, else the email's first letter). */}
                <Avatar className="size-8 rounded-full">
                  <AvatarFallback className="bg-primary font-display text-sm font-semibold text-primary-foreground uppercase">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate text-sm">{email}</span>
                <ChevronsUpDown className="ml-auto" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="min-w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                  <LogOut />
                  {t("signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <Hint label={t("toggleSidebar")} side="right">
        <SidebarRail aria-label={t("toggleSidebar")} />
      </Hint>
    </Sidebar>
  );
}
