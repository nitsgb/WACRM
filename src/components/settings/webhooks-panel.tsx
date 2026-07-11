'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Webhook, Loader2, Plus, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequireRole } from '@/components/auth/require-role';
import { useAuth } from '@/hooks/use-auth';
import { SettingsPanelHead } from './settings-panel-head';
import { Badge } from '@/components/ui/badge';

interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  created_at: string;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function WebhooksPanel() {
  const { canEditSettings } = useAuth();

  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>(['message.received']);
  const [saving, setSaving] = useState(false);

  // One-time secret reveal dialog
  const [secretReveal, setSecretReveal] = useState<{
    webhook: WebhookEndpoint;
    secret: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/account/webhooks', { cache: 'no-store' });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast.error(payload.error || 'Failed to load webhooks');
        return;
      }
      const data = (await res.json()) as { webhooks: WebhookEndpoint[] };
      setWebhooks(data.webhooks);
    } catch (err) {
      console.error('[WebhooksPanel] load error:', err);
      toast.error('Could not reach the server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    if (events.length === 0) {
      toast.error('Select at least one event subscription');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/account/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), events }),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast.error(payload.error || 'Failed to create webhook');
        return;
      }

      const data = (await res.json()) as {
        webhook: WebhookEndpoint;
        secret: string;
      };

      toast.success('Webhook registered successfully');
      setCreateOpen(false);
      setUrl('');
      setEvents(['message.received']);
      
      // Refresh list
      void load();

      // Show secret exactly once
      setSecretReveal(data);
    } catch (err) {
      console.error('[WebhooksPanel] create error:', err);
      toast.error('Could not reach the server');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const confirmDelete = confirm('Are you sure you want to delete this webhook subscription?');
    if (!confirmDelete) return;

    setDeleting(id);
    try {
      const res = await fetch(`/api/account/webhooks/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast.error(payload.error || 'Failed to delete webhook');
        return;
      }
      toast.success('Webhook deleted');
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      console.error('[WebhooksPanel] delete error:', err);
      toast.error('Could not reach the server');
    } finally {
      setDeleting(null);
    }
  }

  function handleToggleEvent(eventName: string) {
    setEvents((prev) =>
      prev.includes(eventName)
        ? prev.filter((e) => e !== eventName)
        : [...prev, eventName]
    );
  }

  const handleCopySecret = () => {
    if (!secretReveal) return;
    navigator.clipboard.writeText(secretReveal.secret);
    toast.success('Signing secret copied to clipboard');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title="Webhooks"
        description={
          <>
            Configure outbound webhooks to push event notifications (like{' '}
            <code className="text-xs">message.received</code>) to external URLs like{' '}
            <strong>n8n</strong>.
          </>
        }
        action={
          <RequireRole min="admin">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              New Webhook
            </Button>
          </RequireRole>
        }
      />

      {webhooks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <Webhook className="text-muted-foreground size-6" />
            <p className="text-muted-foreground mt-2 text-sm">
              No webhook subscriptions yet.
            </p>
            {canEditSettings ? (
              <p className="text-muted-foreground mt-1 text-xs">
                Click <span className="text-foreground">New Webhook</span> to
                link n8n or Zapier.
              </p>
            ) : (
              <p className="text-muted-foreground mt-1 text-xs">
                Ask an admin to register a webhook.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-border divide-y">
              {webhooks.map((w) => (
                <li
                  key={w.id}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-foreground text-sm font-semibold truncate block">
                      {w.url}
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {w.events.map((evt) => (
                        <Badge
                          key={evt}
                          className="border-border bg-muted text-muted-foreground text-[10px]"
                        >
                          {evt}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-muted-foreground mt-1.5 text-xs">
                      Registered {fmtDate(w.created_at)}
                    </p>
                  </div>

                  <RequireRole min="admin">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(w.id)}
                      disabled={deleting === w.id}
                      className="self-start border-red-500/40 bg-red-500/10 text-red-300 hover:border-red-500/60 hover:bg-red-500/20 hover:text-red-200 sm:self-auto"
                    >
                      {deleting === w.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </Button>
                  </RequireRole>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Creation Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md border-border bg-card">
          <DialogHeader>
            <DialogTitle>Register Outbound Webhook</DialogTitle>
            <DialogDescription>
              Enter the target HTTPS endpoint URL (e.g. from n8n) and choose
              events to subscribe to.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="url" className="text-muted-foreground">
                Payload URL *
              </Label>
              <Input
                id="url"
                required
                type="url"
                placeholder="https://n8n.example.com/webhook/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="border-border text-foreground"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-muted-foreground">Event Subscriptions</Label>
              <div className="space-y-2.5">
                {[
                  { name: 'message.received', desc: 'When a customer messages your number' },
                  { name: 'contact.created', desc: 'When a new lead profile is registered' },
                  { name: 'conversation.created', desc: 'When a new chat thread starts' },
                ].map((item) => (
                  <div key={item.name} className="flex items-start gap-3">
                    <Checkbox
                      id={`chk-${item.name}`}
                      checked={events.includes(item.name)}
                      onCheckedChange={() => handleToggleEvent(item.name)}
                    />
                    <div className="grid gap-0.5 leading-none">
                      <Label
                        htmlFor={`chk-${item.name}`}
                        className="text-foreground text-xs font-semibold"
                      >
                        {item.name}
                      </Label>
                      <span className="text-muted-foreground text-[10px]">
                        {item.desc}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                className="border-border text-muted-foreground"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                Create Webhook
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* One-time secret reveal dialog */}
      <Dialog
        open={Boolean(secretReveal)}
        onOpenChange={(open) => !open && setSecretReveal(null)}
      >
        <DialogContent className="sm:max-w-md border-border bg-card">
          <DialogHeader>
            <DialogTitle>Webhook Registered!</DialogTitle>
            <DialogDescription>
              Copy this signing secret. It is used to verify the
              signatures of incoming WACRM alerts. 
              <br />
              <strong className="text-amber-500">
                It will only be shown this once.
              </strong>
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={secretReveal?.secret || ''}
              className="border-border text-foreground font-mono text-xs select-all flex-1"
            />
            <Button size="icon" onClick={handleCopySecret}>
              <Copy className="size-4" />
            </Button>
          </div>

          <DialogFooter>
            <Button onClick={() => setSecretReveal(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
