"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { LogOut, Menu, Settings as SettingsIcon, User, Bot, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ModeToggle } from "@/components/layout/mode-toggle";

const pageTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/inbox": "Inbox",
  "/notifications": "Notifications",
  "/contacts": "Contacts",
  "/pipelines": "Pipelines",
  "/broadcasts": "Broadcasts",
  "/automations": "Automations",
  "/settings": "Settings",
};

function getPageTitle(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  const match = Object.entries(pageTitles).find(([path]) =>
    pathname.startsWith(path),
  );
  return match ? match[1] : "Dashboard";
}

interface HeaderProps {
  /** Wired to the shell's drawer state. Used only on mobile — the
   *  hamburger button is hidden on lg+. */
  onOpenSidebar?: () => void;
}

export function Header({ onOpenSidebar }: HeaderProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { profile, signOut } = useAuth();
  const title = getPageTitle(pathname);

  const convId = searchParams.get("c");
  const [isDisabled, setIsDisabled] = useState<boolean | null>(null);
  const [updating, setUpdating] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    if (!convId) {
      setIsDisabled(null);
      return;
    }

    const fetchState = async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("ai_autoreply_disabled")
        .eq("id", convId)
        .maybeSingle();

      if (error) {
        console.error("Error fetching conversation AI state:", error);
        return;
      }
      if (data) {
        setIsDisabled(data.ai_autoreply_disabled);
      }
    };

    fetchState();

    const channel = supabase
      .channel(`header_conv_${convId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${convId}`,
        },
        (payload) => {
          setIsDisabled(payload.new.ai_autoreply_disabled);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [convId, supabase]);

  const handleToggle = async () => {
    if (!convId || isDisabled === null || updating) return;
    setUpdating(true);
    const nextState = !isDisabled;
    try {
      const { error } = await supabase
        .from("conversations")
        .update({ ai_autoreply_disabled: nextState })
        .eq("id", convId);

      if (error) throw error;
      setIsDisabled(nextState);
      toast.success(
        nextState ? "AI Receptionist Paused (Human Takeover)" : "AI Receptionist Active"
      );
    } catch (err) {
      console.error("Failed to toggle AI mode:", err);
      toast.error("Failed to update AI mode");
    } finally {
      setUpdating(false);
    }
  };

  const initial =
    profile?.full_name?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    "U";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {/* Hamburger — mobile only. 44×44 hit target per Apple HIG. */}
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        {convId && (
          <button
            onClick={handleToggle}
            disabled={updating || isDisabled === null}
            className={`flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold shadow-sm transition-all duration-300 border ${
              isDisabled === null
                ? "opacity-50 cursor-not-allowed text-muted-foreground border-border"
                : isDisabled
                ? "bg-amber-500/10 text-amber-500 border-amber-500/30 hover:bg-amber-500/20"
                : "bg-emerald-500/10 text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/20"
            }`}
          >
            {updating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isDisabled ? (
              <User className="size-3.5" />
            ) : (
              <Bot className="size-3.5" />
            )}
            <span className="hidden sm:inline">
              {isDisabled === null
                ? "Loading AI..."
                : isDisabled
                ? "Staff Active (AI Off)"
                : "AI Active (Bot On)"}
            </span>
          </button>
        )}

        <ModeToggle />

        <DropdownMenu>
        <DropdownMenuTrigger
          className="flex items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-muted/70 focus:bg-muted/70 focus:outline-none data-popup-open:bg-muted/70 sm:gap-3 sm:pl-1 sm:pr-3"
          aria-label="Open account menu"
        >
          <Avatar className="size-8">
            {profile?.avatar_url ? (
              <AvatarImage
                src={profile.avatar_url}
                alt={profile.full_name ?? "Avatar"}
              />
            ) : null}
            <AvatarFallback className="bg-primary/10 text-sm font-medium text-primary">
              {initial}
            </AvatarFallback>
          </Avatar>
          <span className="hidden text-sm font-medium text-foreground sm:inline">
            {profile?.full_name ?? "User"}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="min-w-56 bg-popover text-popover-foreground ring-border"
        >
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium text-foreground">
              {profile?.full_name ?? "User"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {profile?.email ?? ""}
            </p>
          </div>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            render={
              <Link
                href="/settings?tab=profile"
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              />
            }
          >
            <User className="size-4" />
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem
            render={
              <Link
                href="/settings?tab=whatsapp"
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              />
            }
          >
            <SettingsIcon className="size-4" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            onClick={signOut}
            className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
          >
            <LogOut className="size-4" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
