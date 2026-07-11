-- ============================================================
-- 031_scheduled_followups.sql — Multi-day Follow-ups Queue
-- ============================================================

CREATE TABLE IF NOT EXISTS scheduled_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contacts(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES deals(id) ON DELETE CASCADE,
  notion_page_id text,
  appointment_date timestamptz NOT NULL,
  followup_type text NOT NULL CHECK (followup_type IN ('reminder', 'no-show')),
  day_offset integer NOT NULL,
  template_name text NOT NULL,
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'cancelled', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE scheduled_followups ENABLE ROW LEVEL SECURITY;

-- Allow account members to manage follow-ups
DROP POLICY IF EXISTS scheduled_followups_select ON scheduled_followups;
CREATE POLICY scheduled_followups_select ON scheduled_followups FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS scheduled_followups_insert ON scheduled_followups;
CREATE POLICY scheduled_followups_insert ON scheduled_followups FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS scheduled_followups_update ON scheduled_followups;
CREATE POLICY scheduled_followups_update ON scheduled_followups FOR UPDATE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS scheduled_followups_delete ON scheduled_followups;
CREATE POLICY scheduled_followups_delete ON scheduled_followups FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- Trigger for updated_at
DROP TRIGGER IF EXISTS set_updated_at ON scheduled_followups;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON scheduled_followups
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Index for due follow-ups
CREATE INDEX IF NOT EXISTS idx_scheduled_followups_due
  ON scheduled_followups(scheduled_for)
  WHERE status = 'pending';
