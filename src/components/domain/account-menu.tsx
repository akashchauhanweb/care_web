// The signed-in identity control: avatar initials + name + role, with a dropdown (change password,
// sign out). One component so the portal, the public voyages header and the landing nav all show
// the account the same way. `tone="on-navy"` is the light-on-navy variant for the landing hero.
import * as React from "react";
import { useNavigate } from "react-router";
import { ChevronDown, KeyRound, LogOut, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { useSession, homeFor } from "@/app/session";
import { ROLE_LABEL } from "@/lib/rules";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { ChangePasswordDialog } from "@/components/domain/change-password-dialog";

const initials = (name: string) => name.split(" ").map((p) => p[0]).slice(0, 2).join("");

export function AccountMenu({ tone = "light" }: { tone?: "light" | "on-navy" }) {
  const { session, signOut } = useSession();
  const nav = useNavigate();
  const [pwOpen, setPwOpen] = React.useState(false);
  if (!session) return null;
  const onNavy = tone === "on-navy";
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" className={cn("flex h-9 shrink-0 items-center gap-2.5 rounded-sm pr-2 pl-1 whitespace-nowrap transition-colors duration-(--dur-short)",
            onNavy ? "hover:bg-white/10" : "hover:bg-paper-2")}>
            <span className={cn("flex size-7 items-center justify-center rounded-full text-xs font-medium", onNavy ? "bg-brass text-navy-900" : "bg-navy-700 text-white")} aria-hidden>{initials(session.displayName)}</span>
            <span className="text-left leading-tight">
              <span className={cn("block text-sm font-medium", onNavy ? "text-harbor" : "text-ink")}>{session.displayName}</span>
              <span className={cn("block text-xs", onNavy ? "text-mist" : "text-muted")}>{ROLE_LABEL[session.role]}</span>
            </span>
            <ChevronDown className={cn("size-4", onNavy ? "text-mist" : "text-muted")} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent className="w-60">
          <MenuLabel>Signed in as {session.username}</MenuLabel>
          <MenuItem onSelect={() => nav(homeFor(session.role))}><UserRound />My account</MenuItem>
          <MenuItem onSelect={() => setPwOpen(true)}><KeyRound />Change password</MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={() => { signOut(); nav("/"); }}><LogOut />Sign out</MenuItem>
        </MenuContent>
      </Menu>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} username={session.username} />
    </>
  );
}
