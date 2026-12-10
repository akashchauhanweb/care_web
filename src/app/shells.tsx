// App shells (Phase 5). Staff: collapsible sidebar filtered by role, top bar with breadcrumb, command menu and
// account menu. Passenger portal: top navigation on harbor white.
import * as React from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { Check, ChevronDown, PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import { Logo, Mark } from "@/components/domain/logo";
import { AccountMenu } from "@/components/domain/account-menu";
import { NotificationsBell } from "@/components/domain/notifications-bell";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/misc";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Tooltip } from "@/components/ui/overlay";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { can } from "@/lib/rules";
import { cn } from "@/lib/cn";
import { dateRange } from "@/lib/format";
import { useSession } from "./session";
import { itemFor, portalNav, staffNav, type NavItem } from "./nav";
import { PortalTripProvider, usePortalVoyages, type TripMode } from "./portal-trip";
import * as db from "@/mock/data";

/** Name of the record a detail route shows, for the last breadcrumb step. */
function recordName(path: string): string | undefined {
  const [, kind, id] = path.match(/^\/staff\/(groups|ships|trips)\/([^/]+)/) ?? [];
  if (!kind) return undefined;
  if (kind === "trips" && id === "new") return "New trip";
  const n = Number(id);
  if (kind === "groups") return db.guestGroups.find((g) => g.groupId === n)?.groupName;
  if (kind === "ships") return db.ships.find((x) => x.shipId === n)?.shipName;
  return db.trips.find((t) => t.tripId === n)?.tripName;
}

// ---------------- command menu (⌘K) ----------------
function CommandMenu({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: NavItem[] }) {
  const nav = useNavigate();
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const results = items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));
  React.useEffect(() => { if (open) { setQ(""); setActive(0); } }, [open]);
  React.useEffect(() => setActive(0), [q]);
  const go = (i: NavItem) => { onOpenChange(false); nav(i.to); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-32 max-w-sheet translate-y-0 p-0">
        <DialogTitle className="sr-only">Jump to a screen</DialogTitle>
        <div className="flex items-center gap-2.5 border-b border-rule px-4">
          <Search className="size-4 text-muted" aria-hidden />
          <input
            autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jump to a screen"
            role="combobox" aria-expanded aria-controls="cmd-list" aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === "Enter" && results[active]) go(results[active]);
            }}
            className="h-12 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
          />
        </div>
        <ul id="cmd-list" role="listbox" className="max-h-84 list-none overflow-y-auto p-1.5">
          {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted">No screen matches "{q}"</li> : null}
          {results.map((i, n) => (
            <li key={i.to} id={`cmd-${n}`} role="option" aria-selected={n === active}
              onMouseMove={() => setActive(n)} onClick={() => go(i)}
              className={cn("flex h-9 cursor-pointer items-center gap-3 rounded-xs px-3 text-base text-ink", n === active && "bg-paper-2")}>
              <i.icon className="size-4 text-muted" aria-hidden />{i.label}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- staff shell ----------------
const COLLAPSE_KEY = "care.sidebar.collapsed";
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } };

export function StaffShell() {
  const { session } = useSession();
  const loc = useLocation();
  const [collapsed, setCollapsed] = React.useState(readCollapsed);
  const [cmd, setCmd] = React.useState(false);
  React.useEffect(() => { try { localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"); } catch { /* ignore */ } }, [collapsed]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCmd((o) => !o); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!session) return null;
  const sections = staffNav.map((s) => ({ ...s, items: s.items.filter((i) => !i.cap || can(session.role, i.cap)) })).filter((s) => s.items.length);
  const allowed = sections.flatMap((s) => s.items);
  const current = itemFor(loc.pathname);
  const section = staffNav.find((s) => current && s.items.includes(current))?.title;
  const detail = recordName(loc.pathname);

  return (
    // --shell-left lets full-width fixed bars (the booking wizard’s action bar) start at the sidebar’s edge
    <div className="flex min-h-dvh bg-paper" style={{ "--shell-left": collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" } as React.CSSProperties}>
      <aside className={cn("sticky top-0 flex h-dvh shrink-0 flex-col border-r border-rule bg-paper-2",
        collapsed ? "w-(--sidebar-w-collapsed)" : "w-(--sidebar-w)")} aria-label="Staff navigation">
        <div className={cn("flex h-14 shrink-0 items-center border-b border-rule", collapsed ? "justify-center" : "px-4")}>
          <Link to="/">{collapsed ? <Mark className="size-7 text-navy-900" title="CARE Cruise" /> : <Logo size="sm" />}<span className="sr-only">, CARE Cruise home</span></Link>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {sections.map((s, si) => (
            <div key={si} className={cn(si > 0 && "mt-4")}>
              {s.title ? (collapsed ? <div className="mx-2 mb-2 h-px bg-rule" aria-hidden /> : <p className="mb-2 px-2.5 text-xs text-muted">{s.title}</p>) : null}
              <ul className="flex list-none flex-col gap-0.5 p-0">
                {s.items.map((i) => {
                  const isActive = current?.to === i.to;
                  const link = (
                    <Link to={i.to} aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex h-8 items-center gap-2.5 rounded-sm text-base transition-colors duration-(--dur-short)",
                        collapsed ? "justify-center" : "px-2.5",
                        isActive ? "bg-surface font-medium text-ink shadow-card" : "text-ink-2 hover:bg-paper-3 hover:text-ink",
                      )}>
                      <i.icon className={cn("size-4.5 shrink-0", isActive ? "text-sea" : "text-muted")} aria-hidden />
                      <span className={cn(collapsed && "sr-only")}>{i.label}</span>
                    </Link>
                  );
                  return <li key={i.to}>{collapsed ? <Tooltip content={i.label} side="right">{link}</Tooltip> : link}</li>;
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-rule p-2">
          <button type="button" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn("flex h-9 w-full items-center gap-2.5 rounded-sm text-base text-ink-2 hover:bg-paper-3 hover:text-ink", collapsed ? "justify-center" : "px-2.5")}>
            {collapsed ? <PanelLeftOpen className="size-4.5 text-muted" aria-hidden /> : <><PanelLeftClose className="size-4.5 text-muted" aria-hidden />Collapse</>}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-(--z-sticky-nav) flex h-14 shrink-0 items-center gap-4 border-b border-rule bg-surface px-8">
          <nav aria-label="Breadcrumb" className="min-w-0 truncate text-base">
            {section && !(detail && section === current?.label) ? <span className="text-muted">{section}<span className="px-2" aria-hidden>/</span></span> : null}
            {detail && current ? (
              <><Link to={current.to} className="text-muted hover:text-ink hover:underline">{current.label}</Link><span className="px-2 text-muted" aria-hidden>/</span><span className="font-medium text-ink" aria-current="page">{detail}</span></>
            ) : <span className="font-medium text-ink" aria-current="page">{current?.label ?? "Not found"}</span>}
          </nav>
          <button type="button" onClick={() => setCmd(true)} className="ml-auto flex h-9 w-56 shrink-0 items-center gap-2.5 rounded-sm border border-rule-strong bg-surface px-3 text-base text-muted transition-colors duration-(--dur-short) hover:border-ink-2">
            <Search className="size-4" aria-hidden />Jump to a screen<span className="ml-auto flex gap-1"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
          </button>
          <AccountMenu />
        </header>
        <main className="mx-auto w-full max-w-app flex-1 px-8 py-8">
          <Outlet />
        </main>
      </div>
      <CommandMenu open={cmd} onOpenChange={setCmd} items={allowed} />
    </div>
  );
}

// ---------------- passenger portal shell ----------------
export function PortalShell() {
  const { session } = useSession();
  if (!session?.passengerId) return null;
  return <PortalTripProvider passengerId={session.passengerId}><PortalFrame /></PortalTripProvider>;
}

function PortalFrame() {
  const { voyages, current, choose, mode, setMode } = usePortalVoyages();
  const { pathname } = useLocation();
  const nav = useNavigate();
  // Row-2 tabs are per-trip sections; each is active only on its own path.
  const navActive = (to: string) => (to === "/portal" ? pathname === "/portal" : pathname === to || pathname.startsWith(to + "/"));
  // Top-level mode. Upcoming/Past pick which trips the picker below lists (and land on the overview).
  const pickMode = (m: TripMode) => { setMode(m); nav("/portal"); };
  const seg = (active: boolean) => cn("flex h-8 items-center rounded-full px-4 text-sm font-medium transition-colors duration-(--dur-short)",
    active ? "bg-navy-700 text-white" : "text-ink-2 hover:text-ink");

  return (
    <div className="flex min-h-dvh flex-col bg-harbor">
      <header className="sticky top-0 z-(--z-sticky-nav) border-b border-rule bg-harbor">
        <div className="mx-auto flex h-16 max-w-site items-center gap-6 px-10">
          <Link to="/"><Logo size="sm" /><span className="sr-only">, CARE Cruise home</span></Link>
          <div className="inline-flex gap-1 rounded-full border border-rule bg-surface p-1">
            <button type="button" onClick={() => pickMode("upcoming")} className={seg(mode === "upcoming")}>Upcoming trip</button>
            <button type="button" onClick={() => pickMode("past")} className={seg(mode === "past")}>Past trips</button>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {/* A booked guest can always start another booking — on the public voyages page. */}
            <Button size="sm" variant="secondary" asChild><Link to="/voyages"><Plus className="size-4" aria-hidden />Book another trip</Link></Button>
            <NotificationsBell /><AccountMenu />
          </div>
        </div>
        <nav aria-label="Portal" className="mx-auto flex max-w-site gap-6 px-10">
          {portalNav.map((i) => {
            const active = navActive(i.to);
            return (
              <Link key={i.to} to={i.to} aria-current={active ? "page" : undefined}
                className={cn("relative -mb-px flex h-11 items-center gap-2 border-b-2 text-base transition-colors duration-(--dur-short)",
                  active ? "border-brass-ink text-ink" : "border-transparent text-ink-2 hover:text-ink")}>
                <i.icon className="size-4 text-muted" aria-hidden />{i.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Which trip the pages below are about: the picker for the active mode. */}
      {current ? (
        <div className="border-b border-rule bg-paper-2">
          <div className="mx-auto flex max-w-site items-center gap-3 px-10 py-3">
            <span className="text-sm text-muted">{mode === "past" ? "Past trip" : "Your trip"}</span>
            {voyages.length > 1 ? (
              <Menu>
                <MenuTrigger asChild><button type="button" className="flex items-center gap-1.5 rounded-sm px-2 py-1 text-sm font-medium text-ink hover:bg-surface">{current.tripName}, {dateRange(current.startDt ?? undefined, current.endDt ?? undefined)}<ChevronDown className="size-3.5" aria-hidden /></button></MenuTrigger>
                <MenuContent align="start">
                  <MenuLabel>{mode === "past" ? "Past trips" : "Upcoming trips"}</MenuLabel>
                  {voyages.map((v) => (
                    <MenuItem key={v.tripId} onSelect={() => choose(v.tripId)}>
                      <span className="flex w-full items-center justify-between gap-6"><span>{v.tripName}<span className="block text-xs text-muted">{dateRange(v.startDt ?? undefined, v.endDt ?? undefined)}</span></span>{v.tripId === current.tripId ? <Check className="size-4 text-sea" aria-hidden /> : null}</span>
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            ) : <span className="px-2 text-sm font-medium text-ink">{current.tripName}, {dateRange(current.startDt ?? undefined, current.endDt ?? undefined)}</span>}
          </div>
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-site flex-1 px-10 py-12"><Outlet /></main>
      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-site items-center justify-between px-10 py-6 text-sm text-muted">
          <span>Questions about your booking? Your CARE agent can help.</span>
          <Link to="/" className="hover:text-ink">CARE Cruise home</Link>
        </div>
      </footer>
    </div>
  );
}
