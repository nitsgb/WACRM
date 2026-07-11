-- ============================================================
-- 032_setup_standard_pipeline.sql — Setup standard pipelines
-- ============================================================

DO $$
DECLARE
  r_account RECORD;
  v_pipeline_id uuid;
  v_stage_name text;
  v_color text;
  v_pos integer;
  v_stage_names text[] := ARRAY['Lead capture', 'Appointment Book', 'Visit', 'No Show', 'Trial', 'Membership'];
  v_stage_colors text[] := ARRAY['#3b82f6', '#eab308', '#8b5cf6', '#ef4444', '#f97316', '#22c55e'];
BEGIN
  -- For each account, ensure a Sales Pipeline exists
  FOR r_account IN SELECT id, owner_user_id FROM accounts LOOP
    -- Check if a pipeline exists for this account
    SELECT id INTO v_pipeline_id FROM pipelines WHERE account_id = r_account.id LIMIT 1;
    
    IF v_pipeline_id IS NULL THEN
      -- Create a new Sales Pipeline
      INSERT INTO pipelines (account_id, user_id, name)
      VALUES (r_account.id, r_account.owner_user_id, 'Sales Pipeline')
      RETURNING id INTO v_pipeline_id;
    END IF;
    
    -- Now, insert or update the stages for this pipeline
    FOR i IN 1..6 LOOP
      v_stage_name := v_stage_names[i];
      v_color := v_stage_colors[i];
      v_pos := i - 1;
      
      -- Update if stage exists (by name matching in this pipeline) or insert
      IF EXISTS (
        SELECT 1 FROM pipeline_stages 
        WHERE pipeline_id = v_pipeline_id AND LOWER(name) = LOWER(v_stage_name)
      ) THEN
        UPDATE pipeline_stages
        SET position = v_pos, color = v_color
        WHERE pipeline_id = v_pipeline_id AND LOWER(name) = LOWER(v_stage_name);
      ELSE
        INSERT INTO pipeline_stages (pipeline_id, name, color, position)
        VALUES (v_pipeline_id, v_stage_name, v_color, v_pos);
      END IF;
    END LOOP;
  END LOOP;
END $$;
