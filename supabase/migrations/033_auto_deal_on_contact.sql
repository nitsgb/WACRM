-- ============================================================
-- 033_auto_deal_on_contact.sql — Auto-create Deal on Contact
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_contact_create_deal()
RETURNS TRIGGER AS $$
DECLARE
  v_pipeline_id uuid;
  v_stage_id uuid;
BEGIN
  -- Get the default pipeline for this account
  SELECT id INTO v_pipeline_id FROM pipelines 
  WHERE account_id = NEW.account_id
  ORDER BY created_at LIMIT 1;
  
  IF v_pipeline_id IS NOT NULL THEN
    -- Get the 'Lead capture' stage ID in this pipeline
    SELECT id INTO v_stage_id FROM pipeline_stages
    WHERE pipeline_id = v_pipeline_id AND LOWER(name) = 'lead capture'
    LIMIT 1;
    
    IF v_stage_id IS NOT NULL THEN
      -- Insert a deal linked to the contact if it doesn't already exist
      IF NOT EXISTS (
        SELECT 1 FROM public.deals 
        WHERE contact_id = NEW.id AND pipeline_id = v_pipeline_id
      ) THEN
        INSERT INTO public.deals (user_id, account_id, pipeline_id, stage_id, contact_id, title, status, value)
        VALUES (
          NEW.user_id,
          NEW.account_id,
          v_pipeline_id,
          v_stage_id,
          NEW.id,
          COALESCE(NEW.name, NEW.phone),
          'open',
          0
        );
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if exists and recreate
DROP TRIGGER IF EXISTS on_contact_created_create_deal ON public.contacts;
CREATE TRIGGER on_contact_created_create_deal
  AFTER INSERT ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_contact_create_deal();
