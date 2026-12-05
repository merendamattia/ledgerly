"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, CheckCheck, ListFilter, WalletCards } from "lucide-react";
import { FilterChoice } from "@/components/filter-choice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  type NotificationItem,
} from "@/hooks/use-notifications";
import { formatMoney, groupByDay } from "@/lib/format";
import { cn } from "@/lib/utils";

type View = "all" | "unread";

/**
 * Bell in the header plus a right-hand panel listing notifications by day,
 * unread first in weight: tinted row, dot, and an All / Unread switch.
 */
export function NotificationCenter() {
  const t = useTranslations("notifications");
  const tf = useTranslations("filters");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("all");
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const unreadCount = notifications.data?.unreadCount ?? 0;
  const items = (notifications.data?.items ?? []).filter((n) => view === "all" || !n.readAt);
  const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

  function openNotification(notification: NotificationItem) {
    if (!notification.readAt) markRead.mutate(notification.id);
    if (notification.url) router.push(notification.url);
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={t("badgeLabel", { count: unreadCount })}
          />
        }
      >
        <Bell />
        {unreadCount > 0 ? (
          <Badge className="absolute -top-0.5 -right-0.5 min-w-4 justify-center px-1 tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </Badge>
        ) : null}
      </SheetTrigger>
      <SheetContent side="right" className="gap-0 data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-3 border-b">
          <div className="flex flex-col gap-0.5 pr-10">
            <SheetTitle className="text-base font-semibold tracking-tight">{t("centerTitle")}</SheetTitle>
            <SheetDescription>{t("centerDescription")}</SheetDescription>
          </div>
          <div className="flex items-center justify-between gap-2">
            <FilterChoice
              id="status"
              label={tf("status")}
              icon={<ListFilter />}
              value={view}
              onValueChange={setView}
              options={[
                { value: "all", label: t("all") },
                { value: "unread", label: unreadCount ? `${t("unread")} · ${unreadCount}` : t("unread") },
              ]}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unreadCount === 0 || markAllRead.isPending}
              onClick={() => markAllRead.mutate()}
            >
              <CheckCheck data-icon="inline-start" />
              {t("markAllRead")}
            </Button>
          </div>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {notifications.isPending ? (
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : items.length ? (
            groupByDay(items, (n) => n.createdAt).map((group) => (
              <section key={group.key} aria-label={group.label} className="flex flex-col">
                <h3 className="sticky top-0 z-10 border-b bg-popover px-4 py-2 text-xs font-medium text-muted-foreground">
                  {group.label}
                </h3>
                <ul className="flex flex-col divide-y">
                  {group.items.map((notification) => {
                    const unread = !notification.readAt;
                    return (
                      <li key={notification.id}>
                        <button
                          type="button"
                          onClick={() => openNotification(notification)}
                          className={cn(
                            "flex w-full items-start gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted",
                            unread && "bg-primary/5",
                          )}
                        >
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-card text-muted-foreground">
                            <WalletCards className="size-4" />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex items-center gap-2">
                              <span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "font-semibold" : "font-medium")}>
                                {t("importedTitle")}
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {time.format(new Date(notification.createdAt))}
                              </span>
                            </span>
                            <span className="line-clamp-2 text-sm text-muted-foreground">
                              {notification.amount !== null
                                ? t(notification.direction === "INCOME" ? "incomeAdded" : "expenseAdded", {
                                    amount: formatMoney(notification.amount, notification.currency),
                                  })
                                : notification.note || t("transactionReady")}
                            </span>
                          </span>
                          {unread ? (
                            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                              <span className="sr-only">{t("unread")}</span>
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          ) : (
            <Empty className="flex-1">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Bell />
                </EmptyMedia>
                <EmptyTitle>{view === "unread" ? t("unreadEmptyTitle") : t("emptyTitle")}</EmptyTitle>
                <EmptyDescription>
                  {view === "unread" ? t("unreadEmptyDescription") : t("emptyDescription")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
