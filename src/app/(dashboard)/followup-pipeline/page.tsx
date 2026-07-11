"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
} from "lucide-react";
import { cn } from "@/lib/utils";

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
}

interface FollowUp {
  id: string;
  contact_id: string;
  deal_id: string | null;
  notion_page_id: string | null;
  appointment_date: string | null;
  followup_type: string | null;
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
  colData: ColData[];
}

// ─── Column definitions ────────────────────────────────────────────────────────

const COLS = [
  { day: -2,  label: "-2",  desc: "2d Before",  cls: "pre",  icon: "📋", name: "Pre-Reminder (2d)" },
  { day: -1,  label: "-1",  desc: "1d Before",  cls: "pre",  icon: "⏰", name: "Pre-Reminder (1d)" },
  { day:  0,  label:  "0",  desc: "Appt Day",   cls: "appt", icon: "🎯", name: "Appointment Day" },
  { day:  1,  label: "+1",  desc: "Day After",  cls: "post", icon: "💬", name: "Post-Visit Check-in" },
  { day:  2,  label: "+2",  desc: "2d After",   cls: "post", icon: "💪", name: "Motivation (2d)" },
  { day:  4,  label: "+4",  desc: "4d After",   cls: "post", icon: "📊", name: "Progress Check" },
  { day:  7,  label: "+7",  desc: "1 Week",     cls: "long", icon: "🌟", name: "Weekly Follow-up" },
  { day: 15,  label: "+15", desc: "2 Weeks",    cls: "long", icon: "🏆", name: "Biweekly Follow-up" },
  { day: 30,  label: "+30", desc: "1 Month",    cls: "long", icon: "🎖️", name: "Monthly Check-in" },
] as const;

type Filter = "all" | "pending" | "overdue" | "upcoming" | "today";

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

function StatCard({ value, label, icon: Icon, color }: {
  value: string | number; label: string;
  icon: typeof Users; color: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", color)}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="text-2xl font-bold leading-none">{value}</div>
        <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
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
  const [activeFilter, setActiveFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"created-desc" | "appt-asc" | "appt-desc" | "name-asc" | "name-desc">("appt-asc");
  const [selectedFu, setSelectedFu] = useState<{ fu: FollowUp; colName: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!accountId) return;
    setRefreshing(true);
    try {
      const [cRes, fRes, dRes] = await Promise.all([
        supabase.from("contacts").select("id,name,phone").eq("account_id", accountId).order("created_at", { ascending: false }),
        supabase.from("scheduled_followups").select("*").eq("account_id", accountId).order("scheduled_for", { ascending: true }),
        supabase.from("deals").select("id,contact_id,expected_close_date,status,notes").eq("account_id", accountId),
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

  // ── Build rows ──────────────────────────────────────────────────────────────
  const now = new Date();
  const in7 = new Date(); in7.setDate(in7.getDate() + 7);

  const rows: Row[] = contacts.map((c) => {
    const cDeals = deals.filter((d) => d.contact_id === c.id);
    const latestDeal = cDeals.sort((a, b) => (b.expected_close_date ?? "").localeCompare(a.expected_close_date ?? ""))[0] ?? null;
    const apptDate = latestDeal?.expected_close_date ? new Date(latestDeal.expected_close_date) : null;
    const cFus = followups.filter((f) => f.contact_id === c.id);
    const byOffset: Record<number, FollowUp> = {};
    for (const f of cFus) byOffset[f.day_offset] = f;

    const colData: ColData[] = COLS.map((col) => {
      const fu = byOffset[col.day];
      if (!fu) return { status: "none", fu: null, dt: null };
      const dt = new Date(fu.scheduled_for);
      if (fu.status === "sent") return { status: "sent", fu, dt };
      return dt < now ? { status: "overdue", fu, dt } : { status: "pending", fu, dt };
    });

    return { contact: c, latestDeal, apptDate, colData };
  });

  // ── Stats ───────────────────────────────────────────────────────────────────
  const sentCount    = followups.filter((f) => f.status === "sent").length;
  const pendingCount = followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) >= now).length;
  const overdueCount = followups.filter((f) => f.status === "pending" && new Date(f.scheduled_for) < now).length;
  const upcomingAppts = [...new Set(deals.filter((d) => {
    if (!d.expected_close_date) return false;
    const dt = new Date(d.expected_close_date);
    return dt >= now && dt <= in7;
  }).map((d) => d.contact_id))].length;
  const coverage = followups.length ? Math.round((sentCount / followups.length) * 100) : 0;

  // ── Filter & Sort ───────────────────────────────────────────────────────────
  const filtered = rows.filter((r) => {
    if (search && !r.contact.name.toLowerCase().includes(search.toLowerCase())) return false;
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
    // Default: created-desc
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
          <p className="text-sm text-muted-foreground">Loading pipeline…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* ── Page header ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Follow-up Pipeline</h1>
            <p className="text-xs text-muted-foreground">Track every customer's follow-up journey · Auto-refreshes every 60s</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadData}
          disabled={refreshing}
          className="gap-2"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard value={contacts.length}  label="Customers"   icon={Users}         color="bg-blue-500/10 text-blue-400" />
        <StatCard value={upcomingAppts}    label="Appts (7d)"  icon={CalendarDays}  color="bg-cyan-500/10 text-cyan-400" />
        <StatCard value={sentCount}        label="Sent"        icon={CheckCircle2}  color="bg-emerald-500/10 text-emerald-400" />
        <StatCard value={pendingCount}     label="Pending"     icon={Clock}         color="bg-amber-500/10 text-amber-400" />
        <StatCard value={overdueCount}     label="Overdue"     icon={AlertTriangle} color="bg-red-500/10 text-red-400" />
      </div>

      {/* ── Filters & search ── */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Show:</span>
        {(["all","pending","overdue","upcoming","today"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setActiveFilter(f)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              activeFilter === f
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground",
            )}
          >
            {f === "all" ? "All" : f === "pending" ? "Has Pending" : f === "overdue" ? "Has Overdue" : f === "upcoming" ? "Upcoming 7d" : "Today's Appt 🔥"}
          </button>
        ))}

        <div className="flex items-center gap-1.5 ml-auto">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sort:</span>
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
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer…"
            className="h-8 w-44 pl-8 text-sm"
          />
        </div>

        {/* Coverage pill */}
        <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1">
          <TrendingUp className="h-3 w-3 text-primary" />
          <span className="text-xs font-semibold text-foreground">{coverage}%</span>
          <span className="text-xs text-muted-foreground">coverage</span>
        </div>
      </div>

      {/* ── Legend ── */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" />✓ Sent</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500/60" />⏳ Pending</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-500/60" />⚠️ Overdue</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-border" />Not Scheduled</span>
        <span className="ml-auto text-[10px] text-muted-foreground/60">💡 Click any chip to see details</span>
      </div>

      {/* ── Table ── */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-24 text-center">
          <CalendarClock className="h-12 w-12 text-muted-foreground/30" />
          <p className="text-lg font-semibold">No customers match</p>
          <p className="text-sm text-muted-foreground">Try a different filter or search term.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse" style={{ minWidth: "1050px" }}>
            <thead>
              <tr className="border-b border-border bg-card">
                <th className="min-w-[185px] px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Customer
                </th>
                {COLS.map((col) => (
                  <th
                    key={col.day}
                    className={cn(
                      "min-w-[90px] border-l border-border px-2 py-3 text-center",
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
              {filtered.map((row, ri) => {
                const { contact, apptDate, colData } = row;
                const bg = getColor(contact.name);
                const isToday = apptDate ? isSameDay(apptDate, now) : false;
                const apptStr = apptDate
                  ? `${fmtShort(apptDate.toISOString())}${isToday ? " 🔥" : ""}`
                  : "No appointment";

                return (
                  <tr
                    key={contact.id}
                    className={cn(
                      "border-b border-border transition-colors last:border-0 hover:bg-muted/30",
                      ri % 2 === 0 ? "bg-background" : "bg-card/50",
                    )}
                  >
                    {/* Customer cell */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                          style={{ background: bg }}
                        >
                          {getInitials(contact.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{contact.name}</div>
                          <div className="text-[11px] text-muted-foreground">{contact.phone ?? "—"}</div>
                          <div className={cn("text-[10px] font-medium", isToday ? "text-cyan-400" : "text-muted-foreground/70")}>{apptStr}</div>
                        </div>
                      </div>
                    </td>

                    {/* Follow-up chip cells */}
                    {colData.map((col, ci) => (
                      <td
                        key={ci}
                        className={cn(
                          "border-l border-border px-2 py-3 text-center",
                          COLS[ci].cls === "appt" && "bg-cyan-500/5",
                        )}
                      >
                        <div className="flex justify-center">
                          <Chip
                            status={col.status}
                            dt={col.dt}
                            onClick={() => col.fu && setSelectedFu({ fu: col.fu, colName: COLS[ci].name })}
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
    </div>
  );
}
