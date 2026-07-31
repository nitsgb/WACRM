"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  CalendarClock,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CalendarDays,
  Users,
  TrendingUp,
  X,
  Plus,
  Video,
  MapPin,
  Grid,
  LayoutList,
  Send,
  Check,
  Calendar,
  Sparkles,
  ExternalLink,
  MessageSquare,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Contact {
  id: string;
  name: string;
  phone: string | null;
}

interface Deal {
  id: string;
  contact_id: string;
  expected_close_date: string | null;
  status: string;
  notes: string | null;
  title: string | null;
}

interface FollowUp {
  id: string;
  contact_id: string;
  deal_id: string | null;
  notion_page_id: string | null;
  appointment_date: string | null;
  followup_type: string | null;
  session_type: "physical" | "virtual" | null;
  day_offset: number;
  scheduled_for: string;
  status: string;
  template_name: string | null;
}

type ChipStatus = "sent" | "overdue" | "pending" | "none";

interface ColData {
  status: ChipStatus;
  fu: FollowUp | null;
  dt: Date | null;
}

interface Row {
  contact: Contact;
  latestDeal: Deal | null;
  apptDate: Date | null;
  sessionType: "physical" | "virtual";
  colData: ColData[];
}

// ─── Column definitions ────────────────────────────────────────────────────────

const COLS = [
  { day: -2,  label: "-2",  desc: "2d Before",  cls: "pre",  icon: "📋", name: "Pre-Reminder (2d)" },
  { day: -1,  label: "-1",  desc: "1d Before",  cls: "pre",  icon: "⏰", name: "Pre-Reminder (1d)" },
  { day:  0,  label:  "0",  desc: "Session Day",cls: "appt", icon: "🎯", name: "Appointment / Session Day" },
  { day:  1,  label: "+1",  desc: "Day After",  cls: "post", icon: "💬", name: "Post-Session Check-in" },
  { day:  2,  label: "+2",  desc: "2d After",   cls: "post", icon: "💪", name: "Motivation (2d)" },
  { day:  4,  label: "+4",  desc: "4d After",   cls: "post", icon: "📊", name: "Progress Check" },
  { day:  7,  label: "+7",  desc: "1 Week",     cls: "long", icon: "🌟", name: "Weekly Follow-up" },
  { day: 15,  label: "+15", desc: "2 Weeks",    cls: "long", icon: "🏆", name: "Biweekly Follow-up" },
  { day: 30,  label: "+30", desc: "1 Month",    cls: "long", icon: "🎖️", name: "Monthly Check-in" },
] as const;

type Filter = "all" | "pending" | "overdue" | "upcoming" | "today";
type SessionFilter = "all" | "physical" | "virtual";
type ViewMode = "matrix" | "board";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const PALETTE = ["#6366f1","#8b5cf6","#ec4899","#06b6d4","#10b981","#f59e0b","#3b82f6","#14b8a6","#f97316"];
function getColor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff;
  return PALETTE[Math.abs(h) % PALETTE.length];
}
function getInitials(name: string): string {
  return name.split(" ").map((p) => p[0]).join("").toUpperCase().slice(0, 2);
}
function fmtShort(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", timeZone: "Asia/Kolkata",
  });
}
function fmtFull(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
  });
}
function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

// ─── Chip component ───────────────────────────────────────────────────────────

function Chip({ status, dt, onClick }: { status: ChipStatus; dt: Date | null; onClick: () => void }) {
  if (status === "none") {
    return (
      <div className="flex h-12 w-16 items-center justify-center rounded-lg border border-dashed border-border/40 text-muted-foreground/20">
        <span className="text-xl">·</span>
      </div>
    );
  }

  const cfg = {
    sent:    { bg: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20", icon: "✓",  label: "Sent" },
    pending: { bg: "bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20",         icon: "⏳", label: dt ? fmtShort(dt.toISOString()) : "Pending" },
    overdue: { bg: "bg-red-500/10 border-red-500/30 text-red-400 hover:bg-red-500/20",                 icon: "⚠️", label: "Overdue" },
  }[status];

  return (
    <button
      onClick={onClick}
      className={cn(
        "flex h-12 w-16 cursor-pointer flex-col items-center justify-center rounded-lg border transition-all hover:scale-105",
        cfg.bg,
      )}
    >
      <span className="text-base leading-none">{cfg.icon}</span>
      <span className="mt-1 text-[8px] font-semibold leading-none opacity-85">{cfg.label}</span>
    </button>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({ value, label, icon: Icon, color, sublabel }: {
  value: string | number; label: string;
  icon: typeof Users; color: string; sublabel?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", color)}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="text-2xl font-bold leading-none">{value}</div>
        <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        {sublabel && <div className="mt-0.5 text-[10px] text-muted-foreground/70">{sublabel}</div>}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function FollowUpPipelinePage() {
  const supabase = createClient();
  const { accountId } = useAuth();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [followups, setFollowups] = useState<FollowUp[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  // Filtering & View state
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>("all");
  const [activeFilter, setActiveFilter] = useState<Filter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("matrix");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"created-desc" | "appt-asc" | "appt-desc" | "name-asc" | "name-desc">("appt-asc");
  const [selectedFu, setSelectedFu] = useState<{ fu: FollowUp; colName: string; contactName?: string; contactPhone?: string } | null>(null);

  // Manual booking states
  const [showBookingDialog, setShowBookingDialog] = useState(false);
  const [bookingName, setBookingName] = useState("");
  const [bookingPhone, setBookingPhone] = useState("");
  const [bookingCategory, setBookingCategory] = useState<"physical" | "virtual">("physical");
  const [bookingDate, setBookingDate] = useState("");
  const [bookingTime, setBookingTime] = useState("08:00");
  const [bookingWeight, setBookingWeight] = useState("");
  const [bookingGoal, setBookingGoal] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);

  // When switching booking category, auto set default time
  const handleCategoryChange = (cat: "physical" | "virtual") => {
    setBookingCategory(cat);
    if (cat === "virtual") {
      setBookingTime("19:00");
    } else {
      setBookingTime("08:00");
    }
  };

  const handleCreateManualBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountId) return;
    if (!bookingName || !bookingPhone || !bookingDate) {
      toast.error("Please fill in Name, Phone and Date");
      return;
    }

    setBookingLoading(true);
    try {
      const response = await fetch("/api/v1/manual-booking", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: bookingName,
          phone: bookingPhone,
          date: bookingDate,
          time: bookingTime,
          weight: bookingWeight,
          goal: bookingGoal,
          category: bookingCategory === "virtual" ? "virtual-7pm" : "physical",
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to log manual booking");
      }

      toast.success(
        `Logged ${bookingCategory === "virtual" ? "Virtual (7 PM)" : "Physical Visit"} booking & follow-ups scheduled!`
      );
      setShowBookingDialog(false);
      
      setBookingName("");
      setBookingPhone("");
      setBookingDate("");
      setBookingTime("08:00");
      setBookingWeight("");
      setBookingGoal("");
      setBookingCategory("physical");

      loadData();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to log manual booking");
    } finally {
      setBookingLoading(false);
    }
  };

  const loadData = useCallback(async () => {
    if (!accountId) return;
    setRefreshing(true);
    try {
      const [cRes, fRes, dRes] = await Promise.all([
        supabase.from("contacts").select("id,name,phone").eq("account_id", accountId).order("created_at", { ascending: false }),
        supabase.from("scheduled_followups").select("*").eq("account_id", accountId).order("scheduled_for", { ascending: true }),
        supabase.from("deals").select("id,contact_id,expected_close_date,status,notes,title").eq("account_id", accountId),
      ]);
      if (cRes.data) setContacts(cRes.data as Contact[]);
      if (fRes.data) setFollowups(fRes.data as FollowUp[]);
      if (dRes.data) setDeals(dRes.data as Deal[]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accountId, supabase]);

  useEffect(() => { loadData(); }, [loadData]);

  // Auto-refresh every 60 seconds
  useEffect(() => {
    const t = setInterval(loadData, 60_000);
    return () => clearInterval(t);
  }, [loadData]);

  // Handle Mark FollowUp Status
  async function handleUpdateFollowupStatus(fuId: string, newStatus: string) {
    try {
      const { error } = await supabase
        .from("scheduled_followups")
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq("id", fuId);

      if (error) throw error;
      toast.success(`Follow-up marked as ${newStatus}`);
      setSelectedFu(null);
      loadData();
    } catch (err: any) {
      toast.error("Failed to update status");
    }
  }

  // ── Helper to detect session type per contact ────────────────────────────────
  const contactSessionTypeMap = useMemo(() => {
    const map = new Map<string, "physical" | "virtual">();
    contacts.forEach((c) => {
      const cFus = followups.filter((f) => f.contact_id === c.id);
      const virtualFu = cFus.find((f) => f.session_type === "virtual" || (f.template_name && f.template_name.includes("virtual")));
      const cDeals = deals.filter((d) => d.contact_id === c.id);
      const virtualDeal = cDeals.find((d) => (d.notes && d.notes.toLowerCase().includes("virtual")) || (d.title && d.title.toLowerCase().includes("virtual")));

      if (virtualFu || virtualDeal) {
        map.set(c.id, "virtual");
      } else {
        map.set(c.id, "physical");
      }
    });
    return map;
  }, [contacts, followups, deals]);

  // ── Build rows ──────────────────────────────────────────────────────────────
  const now = new Date();
  const in7 = new Date(); in7.setDate(in7.getDate() + 7);

  const rows: Row[] = contacts.map((c) => {
    const cDeals = deals.filter((d) => d.contact_id === c.id);
    const latestDeal = cDeals.sort((a, b) => (b.expected_close_date ?? "").localeCompare(a.expected_close_date ?? ""))[0] ?? null;
    const apptDate = latestDeal?.expected_close_date ? new Date(latestDeal.expected_close_date) : null;
    const cFus = followups.filter((f) => f.contact_id === c.id);
    const sessionType = contactSessionTypeMap.get(c.id) || "physical";

    const colData: ColData[] = COLS.map((col) => {
      const colFus = cFus.filter((f) => f.day_offset === col.day);
      if (colFus.length === 0) return { status: "none", fu: null, dt: null };

      // Prioritize pending/scheduled followups over older sent ones
      const pendingFu = colFus.find((f) => f.status === "pending" || f.status === "scheduled");
      const targetFu = pendingFu || colFus[colFus.length - 1];

      const dt = new Date(targetFu.scheduled_for);

      if (targetFu.status === "sent") {
        if (dt > now) {
          return { status: "pending", fu: targetFu, dt };
        }
        return { status: "sent", fu: targetFu, dt };
      }

      return dt < now ? { status: "overdue", fu: targetFu, dt } : { status: "pending", fu: targetFu, dt };
    });

    return { contact: c, latestDeal, apptDate, sessionType, colData };
  });

  // ── Helicopter Stats ─────────────────────────────────────────────────────────
  const physicalCount = rows.filter((r) => r.sessionType === "physical").length;
  const virtualCount  = rows.filter((r) => r.sessionType === "virtual").length;
  const sentCount     = followups.filter((f) => f.status === "sent").length;
  const pendingCount  = followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) >= now).length;
  const overdueCount  = followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) < now).length;
  const coverage      = followups.length ? Math.round((sentCount / followups.length) * 100) : 0;

  // ── Filter & Sort ───────────────────────────────────────────────────────────
  const filtered = rows.filter((r) => {
    // Session filter (All, Physical, Virtual)
    if (sessionFilter === "physical" && r.sessionType !== "physical") return false;
    if (sessionFilter === "virtual" && r.sessionType !== "virtual") return false;

    // Search filter
    if (search && !r.contact.name.toLowerCase().includes(search.toLowerCase()) && !(r.contact.phone && r.contact.phone.includes(search))) {
      return false;
    }

    // Status filter
    if (activeFilter === "pending") return r.colData.some((c) => c.status === "pending");
    if (activeFilter === "overdue") return r.colData.some((c) => c.status === "overdue");
    if (activeFilter === "upcoming") {
      if (!r.apptDate) return false;
      return r.apptDate >= now && r.apptDate <= in7;
    }
    if (activeFilter === "today") {
      if (!r.apptDate) return false;
      return isSameDay(r.apptDate, now);
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === "appt-asc") {
      if (!a.apptDate) return 1;
      if (!b.apptDate) return -1;
      return a.apptDate.getTime() - b.apptDate.getTime();
    }
    if (sortBy === "appt-desc") {
      if (!a.apptDate) return 1;
      if (!b.apptDate) return -1;
      return b.apptDate.getTime() - a.apptDate.getTime();
    }
    if (sortBy === "name-asc") {
      return a.contact.name.localeCompare(b.contact.name);
    }
    if (sortBy === "name-desc") {
      return b.contact.name.localeCompare(a.contact.name);
    }
    return b.contact.id.localeCompare(a.contact.id);
  });

  // ── Column header color ─────────────────────────────────────────────────────
  const clsMap: Record<string, string> = {
    pre:  "text-amber-400",
    appt: "text-cyan-400",
    post: "text-emerald-400",
    long: "text-violet-400",
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading follow-up pipeline…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* ── Page Header ── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary shadow-sm border border-primary/20">
            <CalendarClock className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Follow-Up Pipeline</h1>
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[10px] font-semibold">
                Live Sync
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Comprehensive schedule for Physical Body Analysis & Virtual Sessions (7 PM)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            onClick={() => setShowBookingDialog(true)}
            className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add Booking
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={refreshing}
            className="gap-2 border-border bg-card"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Stats helicopter cards ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard value={contacts.length} label="Total Customers" icon={Users} color="bg-blue-500/10 text-blue-400" />
        <StatCard value={physicalCount} label="Physical Body Analysis" icon={MapPin} color="bg-emerald-500/10 text-emerald-400" sublabel="In-Person Visits" />
        <StatCard value={virtualCount} label="Virtual Sessions" icon={Video} color="bg-indigo-500/10 text-indigo-400" sublabel="7 PM Evening" />
        <StatCard value={pendingCount} label="Pending Reminders" icon={Clock} color="bg-amber-500/10 text-amber-400" />
        <StatCard value={overdueCount} label="Overdue Items" icon={AlertTriangle} color="bg-red-500/10 text-red-400" />
      </div>

      {/* ── Session Type Filter Tabs & View Mode Toggle ── */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-border/80 pb-4">
        {/* Session Type Filter Tabs */}
        <div className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-1 border border-border/40">
          <button
            type="button"
            onClick={() => setSessionFilter("all")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer",
              sessionFilter === "all"
                ? "bg-card text-foreground shadow-sm border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span>All Sessions</span>
            <span className="ml-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-primary font-bold">
              {rows.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSessionFilter("physical")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer",
              sessionFilter === "physical"
                ? "bg-card text-emerald-400 shadow-sm border border-emerald-500/30"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
            <span>🏋️ Physical Body Analysis</span>
            <span className="ml-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400 font-bold">
              {physicalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSessionFilter("virtual")}
            className={cn(
              "flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer",
              sessionFilter === "virtual"
                ? "bg-card text-indigo-400 shadow-sm border border-indigo-500/30"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Video className="h-3.5 w-3.5 text-indigo-400" />
            <span>💻 Virtual Sessions (7 PM)</span>
            <span className="ml-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-400 font-bold">
              {virtualCount}
            </span>
          </button>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg bg-muted/60 p-1 border border-border/40">
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                viewMode === "matrix"
                  ? "bg-card text-foreground shadow-sm border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Grid className="h-3.5 w-3.5" />
              <span>Timeline Matrix</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                viewMode === "board"
                  ? "bg-card text-foreground shadow-sm border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>Daily Action Board</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Filters & search controls ── */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status:</span>
        {(["all","pending","overdue","upcoming","today"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setActiveFilter(f)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
              activeFilter === f
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground",
            )}
          >
            {f === "all" ? "All Statuses" : f === "pending" ? "Has Pending" : f === "overdue" ? "Has Overdue ⚠️" : f === "upcoming" ? "Upcoming 7d" : "Today's Appts 🔥"}
          </button>
        ))}

        <div className="flex items-center gap-2 ml-auto">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or mobile…"
              className="h-8 w-48 pl-8 text-xs bg-card border-border"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-8 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none"
          >
            <option value="appt-asc">Visit Date (Soonest first)</option>
            <option value="appt-desc">Visit Date (Latest first)</option>
            <option value="created-desc">Newest Customer</option>
            <option value="name-asc">Name (A-Z)</option>
            <option value="name-desc">Name (Z-A)</option>
          </select>

          <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1">
            <TrendingUp className="h-3 w-3 text-emerald-400" />
            <span className="text-xs font-semibold text-foreground">{coverage}%</span>
            <span className="text-[10px] text-muted-foreground">sent</span>
          </div>
        </div>
      </div>

      {/* ── Legend ── */}
      <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground bg-card/60 p-2.5 rounded-lg border border-border/50">
        <span className="flex items-center gap-1.5 font-medium text-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />✓ Sent</span>
        <span className="flex items-center gap-1.5 font-medium text-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />⏳ Pending</span>
        <span className="flex items-center gap-1.5 font-medium text-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" />⚠️ Overdue</span>
        <span className="flex items-center gap-1.5"><Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[10px]"><MapPin className="h-2.5 w-2.5 mr-0.5" /> Physical Visit</Badge></span>
        <span className="flex items-center gap-1.5"><Badge className="bg-indigo-500/10 text-indigo-400 border-indigo-500/20 text-[10px]"><Video className="h-2.5 w-2.5 mr-0.5" /> Virtual 7PM</Badge></span>
        <span className="ml-auto text-[11px] text-muted-foreground/80">💡 Click any item to send WhatsApp or manage follow-up status</span>
      </div>

      {/* ── Main View Options ── */}
      {viewMode === "board" ? (
        /* ── DAILY ACTION BOARD VIEW ── */
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Column 1: Overdue */}
          <div className="flex flex-col gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4">
            <div className="flex items-center justify-between border-b border-red-500/20 pb-2.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-400" />
                <h3 className="font-bold text-sm text-foreground">Overdue Action Items</h3>
              </div>
              <Badge className="bg-red-500/20 text-red-400 border-red-500/30">
                {followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) < now).length}
              </Badge>
            </div>

            <div className="flex flex-col gap-3 max-h-[600px] overflow-y-auto pr-1">
              {followups
                .filter((f) => f.status === "pending" && new Date(f.scheduled_for) < now)
                .map((fu) => {
                  const contact = contacts.find((c) => c.id === fu.contact_id);
                  const sessionType = contact ? contactSessionTypeMap.get(contact.id) : "physical";
                  if (!contact) return null;
                  if (sessionFilter === "physical" && sessionType !== "physical") return null;
                  if (sessionFilter === "virtual" && sessionType !== "virtual") return null;

                  return (
                    <div
                      key={fu.id}
                      onClick={() => setSelectedFu({ fu, colName: `Offset ${fu.day_offset}d`, contactName: contact.name, contactPhone: contact.phone || undefined })}
                      className="flex flex-col gap-2 rounded-lg border border-red-500/30 bg-card p-3 shadow-sm hover:border-red-500/50 cursor-pointer transition-all hover:translate-y-[-1px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-foreground">{contact.name}</span>
                        {sessionType === "virtual" ? (
                          <Badge className="bg-indigo-500/10 text-indigo-400 border-indigo-500/30 text-[10px]">
                            <Video className="h-3 w-3 mr-1" /> Virtual 7PM
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 text-[10px]">
                            <MapPin className="h-3 w-3 mr-1" /> Physical
                          </Badge>
                        )}
                      </div>

                      <div className="text-xs font-mono text-muted-foreground">{contact.phone || "No Mobile"}</div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground border-t border-border/40 pt-2 mt-1">
                        <span className="font-medium text-red-400">Scheduled: {fmtShort(fu.scheduled_for)}</span>
                        <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[10px]">{fu.template_name || `Day ${fu.day_offset}`}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Column 2: Due Today */}
          <div className="flex flex-col gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-2.5">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-400" />
                <h3 className="font-bold text-sm text-foreground">Due Today</h3>
              </div>
              <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30">
                {followups.filter((f) => f.status === "pending" && isSameDay(new Date(f.scheduled_for), now)).length}
              </Badge>
            </div>

            <div className="flex flex-col gap-3 max-h-[600px] overflow-y-auto pr-1">
              {followups
                .filter((f) => f.status === "pending" && isSameDay(new Date(f.scheduled_for), now))
                .map((fu) => {
                  const contact = contacts.find((c) => c.id === fu.contact_id);
                  const sessionType = contact ? contactSessionTypeMap.get(contact.id) : "physical";
                  if (!contact) return null;
                  if (sessionFilter === "physical" && sessionType !== "physical") return null;
                  if (sessionFilter === "virtual" && sessionType !== "virtual") return null;

                  return (
                    <div
                      key={fu.id}
                      onClick={() => setSelectedFu({ fu, colName: `Offset ${fu.day_offset}d`, contactName: contact.name, contactPhone: contact.phone || undefined })}
                      className="flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-card p-3 shadow-sm hover:border-amber-500/50 cursor-pointer transition-all hover:translate-y-[-1px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-foreground">{contact.name}</span>
                        {sessionType === "virtual" ? (
                          <Badge className="bg-indigo-500/10 text-indigo-400 border-indigo-500/30 text-[10px]">
                            <Video className="h-3 w-3 mr-1" /> Virtual 7PM
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 text-[10px]">
                            <MapPin className="h-3 w-3 mr-1" /> Physical
                          </Badge>
                        )}
                      </div>

                      <div className="text-xs font-mono text-muted-foreground">{contact.phone || "No Mobile"}</div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground border-t border-border/40 pt-2 mt-1">
                        <span className="font-medium text-amber-400">Due Today</span>
                        <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[10px]">{fu.template_name || `Day ${fu.day_offset}`}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Column 3: Upcoming (Next 7 Days) */}
          <div className="flex flex-col gap-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4">
            <div className="flex items-center justify-between border-b border-indigo-500/20 pb-2.5">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-indigo-400" />
                <h3 className="font-bold text-sm text-foreground">Upcoming (Next 7 Days)</h3>
              </div>
              <Badge className="bg-indigo-500/20 text-indigo-400 border-indigo-500/30">
                {followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) > now && new Date(f.scheduled_for) <= in7).length}
              </Badge>
            </div>

            <div className="flex flex-col gap-3 max-h-[600px] overflow-y-auto pr-1">
              {followups
                .filter((f) => f.status === "pending" && new Date(f.scheduled_for) > now && new Date(f.scheduled_for) <= in7)
                .map((fu) => {
                  const contact = contacts.find((c) => c.id === fu.contact_id);
                  const sessionType = contact ? contactSessionTypeMap.get(contact.id) : "physical";
                  if (!contact) return null;
                  if (sessionFilter === "physical" && sessionType !== "physical") return null;
                  if (sessionFilter === "virtual" && sessionType !== "virtual") return null;

                  return (
                    <div
                      key={fu.id}
                      onClick={() => setSelectedFu({ fu, colName: `Offset ${fu.day_offset}d`, contactName: contact.name, contactPhone: contact.phone || undefined })}
                      className="flex flex-col gap-2 rounded-lg border border-indigo-500/30 bg-card p-3 shadow-sm hover:border-indigo-500/50 cursor-pointer transition-all hover:translate-y-[-1px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-foreground">{contact.name}</span>
                        {sessionType === "virtual" ? (
                          <Badge className="bg-indigo-500/10 text-indigo-400 border-indigo-500/30 text-[10px]">
                            <Video className="h-3 w-3 mr-1" /> Virtual 7PM
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 text-[10px]">
                            <MapPin className="h-3 w-3 mr-1" /> Physical
                          </Badge>
                        )}
                      </div>

                      <div className="text-xs font-mono text-muted-foreground">{contact.phone || "No Mobile"}</div>

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground border-t border-border/40 pt-2 mt-1">
                        <span className="font-medium text-indigo-400">Scheduled: {fmtShort(fu.scheduled_for)}</span>
                        <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[10px]">{fu.template_name || `Day ${fu.day_offset}`}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      ) : (
        /* ── TIMELINE MATRIX VIEW ── */
        filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-24 text-center">
            <CalendarClock className="h-12 w-12 text-muted-foreground/30" />
            <p className="text-lg font-semibold">No follow-ups match</p>
            <p className="text-sm text-muted-foreground">Try selecting a different session tab or search term.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <table className="w-full border-collapse" style={{ minWidth: "1150px" }}>
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="min-w-[220px] px-4 py-3.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Customer & Session Type
                  </th>
                  {COLS.map((col) => (
                    <th
                      key={col.day}
                      className={cn(
                        "min-w-[95px] border-l border-border px-2 py-3.5 text-center",
                        col.cls === "appt" && "bg-cyan-500/5",
                      )}
                    >
                      <div className={cn("text-sm font-bold", clsMap[col.cls])}>{col.label}</div>
                      <div className="mt-0.5 text-[9px] font-medium text-muted-foreground">{col.desc}</div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filtered.map((r) => {
                  const color = getColor(r.contact.name);
                  const initials = getInitials(r.contact.name);

                  return (
                    <tr key={r.contact.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                      {/* Customer info cell */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
                            style={{ backgroundColor: color }}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-semibold text-sm text-foreground">{r.contact.name}</span>
                              {r.sessionType === "virtual" ? (
                                <Badge className="bg-indigo-500/10 text-indigo-400 border-indigo-500/30 text-[9px] px-1.5 py-0 h-4">
                                  <Video className="h-2.5 w-2.5 mr-0.5" /> Virtual
                                </Badge>
                              ) : (
                                <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 text-[9px] px-1.5 py-0 h-4">
                                  <MapPin className="h-2.5 w-2.5 mr-0.5" /> Physical
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-muted-foreground truncate">
                              {r.contact.phone || "No phone"}
                            </div>
                            {r.apptDate && (
                              <div className="text-[10px] text-muted-foreground/80 mt-0.5">
                                Appt: {fmtShort(r.apptDate.toISOString())}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Offset chips */}
                      {r.colData.map((col, idx) => (
                        <td
                          key={COLS[idx].day}
                          className={cn(
                            "border-l border-border px-2 py-3 text-center align-middle",
                            COLS[idx].cls === "appt" && "bg-cyan-500/5",
                          )}
                        >
                          <div className="flex justify-center">
                            <Chip
                              status={col.status}
                              dt={col.dt}
                              onClick={() => {
                                if (col.fu) {
                                  setSelectedFu({
                                    fu: col.fu,
                                    colName: COLS[idx].name,
                                    contactName: r.contact.name,
                                    contactPhone: r.contact.phone || undefined,
                                  });
                                }
                              }}
                            />
                          </div>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ── Detail modal ── */}
      <Dialog open={!!selectedFu} onOpenChange={() => setSelectedFu(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="text-xl">
                {selectedFu?.fu.status === "sent" ? "✓" : selectedFu?.fu && new Date(selectedFu.fu.scheduled_for) < now ? "⚠️" : "⏳"}
              </span>
              {selectedFu?.colName}
            </DialogTitle>
          </DialogHeader>
          {selectedFu && (() => {
            const details: [string, string][] = [
              ["Status", selectedFu.fu.status === "sent" ? "✅ Sent" : new Date(selectedFu.fu.scheduled_for) < now ? "⚠️ Overdue" : "⏳ Pending"],
              ["Scheduled For", fmtFull(selectedFu.fu.scheduled_for)],
            ];
            if (selectedFu.fu.appointment_date) {
              details.push(["Appointment", fmtFull(selectedFu.fu.appointment_date)]);
            }
            if (selectedFu.fu.followup_type) {
              details.push(["Type", selectedFu.fu.followup_type]);
            }
            if (selectedFu.fu.template_name) {
              details.push(["Template", selectedFu.fu.template_name]);
            }
            details.push(["Day Offset", `${selectedFu.fu.day_offset >= 0 ? "+" : ""}${selectedFu.fu.day_offset} days`]);
            if (selectedFu.fu.notion_page_id) {
              details.push(["Notion ID", selectedFu.fu.notion_page_id.slice(0, 20) + "…"]);
            }

            return (
              <div className="flex flex-col gap-0 divide-y divide-border text-sm">
                {details.map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between py-2.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{key}</span>
                    <span className="max-w-[200px] text-right font-medium">{val}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── Manual Booking modal ── */}
      <Dialog open={showBookingDialog} onOpenChange={setShowBookingDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Manual Booking</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateManualBooking} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer Name</label>
              <Input
                required
                value={bookingName}
                onChange={(e) => setBookingName(e.target.value)}
                placeholder="e.g. John Doe"
                className="w-full"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Phone Number</label>
              <Input
                required
                type="tel"
                value={bookingPhone}
                onChange={(e) => setBookingPhone(e.target.value)}
                placeholder="e.g. 919999999999 (include country code)"
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visit Date</label>
                <Input
                  required
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full"
                />
              </div>
              
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visit Time</label>
                <Input
                  required
                  type="time"
                  value={bookingTime}
                  onChange={(e) => setBookingTime(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Weight (kg)</label>
              <Input
                type="number"
                step="0.1"
                value={bookingWeight}
                onChange={(e) => setBookingWeight(e.target.value)}
                placeholder="e.g. 72.5"
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Goal</label>
              <Input
                value={bookingGoal}
                onChange={(e) => setBookingGoal(e.target.value)}
                placeholder="e.g. Weight Loss / Muscle Gain"
                className="w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowBookingDialog(false)}
                disabled={bookingLoading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={bookingLoading}
              >
                {bookingLoading ? "Saving..." : "Log & Schedule"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
