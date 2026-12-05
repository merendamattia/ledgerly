import { cookies } from "next/headers";
import { AuthGuard } from "@/components/auth-guard";
import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import { SearchProvider } from "@/components/search-context";
import { CashflowPeriodProvider } from "@/components/cashflow/period-context";
import { ReleaseAnnouncement } from "@/components/release-announcement";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { DEFAULT_LOCALE, getMessages, isLocale, LOCALE_COOKIE } from "@/i18n/config";

/**
 * Renders the authenticated app shell: collapsible sidebar, sticky page header
 * and the routed content.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const hint = store.get(LOCALE_COOKIE)?.value;
  const messages = getMessages(isLocale(hint) ? hint : DEFAULT_LOCALE);
  return (
    <AuthGuard>
      <ReleaseAnnouncement />
      <SearchProvider>
        <CashflowPeriodProvider>
          <SidebarProvider defaultOpen={store.get("sidebar_state")?.value !== "false"}>
            <a
              href="#main-content"
              className="sr-only fixed top-2 left-2 z-50 rounded-lg bg-foreground px-3 py-2 text-background focus:not-sr-only"
            >
              {messages.nav.skipContent}
            </a>
            <AppSidebar />
            <SidebarInset className="min-w-0">
              <AppHeader />
              <div
                id="main-content"
                tabIndex={-1}
                className="mx-auto w-full max-w-[100rem] flex-1 p-3 outline-none sm:p-4 lg:p-6"
              >
                {children}
              </div>
            </SidebarInset>
          </SidebarProvider>
        </CashflowPeriodProvider>
      </SearchProvider>
    </AuthGuard>
  );
}
