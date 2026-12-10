// Notifications bell (D-032): polls /me/notifications so a signed-in guest sees a new wallet request
// without reloading. Opening one marks it read and jumps to the wallet, where they approve or decline.
// Shared by the portal, the public voyages header and the landing nav; it is passenger-scoped, so the
// public pages only render it for a PASSENGER session. tone="on-navy" is the light variant for the hero.
import * as React from "react";
import { useNavigate } from "react-router";
import { Bell } from "lucide-react";
import { cn } from "@/lib/cn";
import { dateTime } from "@/lib/format";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/overlay";
import { getMyNotifications, markAllNotificationsRead, markNotificationRead, type Notification } from "@/api/wallet";

export function NotificationsBell({ tone = "light" }: { tone?: "light" | "on-navy" }) {
  const nav = useNavigate();
  const [items, setItems] = React.useState<Notification[]>([]);
  const [unread, setUnread] = React.useState(0);
  const onNavy = tone === "on-navy";

  const load = React.useCallback(async () => {
    try { const r = await getMyNotifications(); setItems(r.items); setUnread(r.unread); } catch { /* ignore transient */ }
  }, []);
  React.useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => clearInterval(t);
  }, [load]);

  async function open(n: Notification) {
    if (!n.isRead) { try { await markNotificationRead(n.notificationId); } catch { /* ignore */ } void load(); }
    if (n.relatedRequestId) nav("/portal/wallet");
  }
  async function readAll() { try { await markAllNotificationsRead(); } catch { /* ignore */ } void load(); }

  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className={cn("relative flex size-9 items-center justify-center rounded-full transition-colors duration-(--dur-short)",
            onNavy ? "text-mist hover:bg-white/10 hover:text-white" : "text-ink-2 hover:bg-paper-2 hover:text-ink")}>
          <Bell className="size-5" aria-hidden />
          {unread > 0 ? <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">{unread > 9 ? "9+" : unread}</span> : null}
        </button>
      </MenuTrigger>
      <MenuContent align="end" className="w-80">
        <div className="flex items-center justify-between pr-2">
          <MenuLabel>Notifications</MenuLabel>
          {unread > 0 ? <button type="button" onClick={readAll} className="text-xs text-sea hover:underline">Mark all read</button> : null}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted">You’re all caught up.</p>
        ) : items.slice(0, 8).map((n) => (
          <MenuItem key={n.notificationId} onSelect={() => void open(n)} className="flex-col items-start gap-0.5">
            <span className="flex w-full items-center gap-2">
              {!n.isRead ? <span className="size-1.5 shrink-0 rounded-full bg-sea" aria-hidden /> : null}
              <span className={cn("text-sm", n.isRead ? "text-ink-2" : "font-medium text-ink")}>{n.title}</span>
            </span>
            {n.body ? <span className="w-full text-xs text-muted">{n.body}</span> : null}
            <span className="text-[11px] text-muted">{dateTime(n.createdAt)}</span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
