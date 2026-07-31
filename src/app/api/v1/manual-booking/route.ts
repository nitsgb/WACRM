import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Resolve accountId from profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('account_id')
      .eq('user_id', user.id)
      .maybeSingle();

    const accountId = profile?.account_id;
    if (!accountId) {
      return NextResponse.json({ error: 'No account associated with user' }, { status: 403 });
    }

    const { name, phone, date, time, weight, goal, category } = await request.json();
    if (!name || !phone || !date) {
      return NextResponse.json({ error: 'Name, Phone and Date are required' }, { status: 400 });
    }

    const isVirtual = category === 'virtual-7pm' || (category && category.toLowerCase().includes('virtual'));
    const bookingCategory = isVirtual ? 'Virtual (7 PM)' : 'In-Person / Club Visit';
    const effectiveTime = isVirtual ? '19:00' : (time || '08:00');

    // 1. Resolve appointment date & time in local timezone (IST)
    const apptDateStr = `${date}T${effectiveTime}:00`;
    const apptDate = new Date(apptDateStr);

    // 2. Find or Create Contact
    const cleanPhone = phone.replace(/\D/g, "");
    if (!cleanPhone) {
      return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
    }

    let contactId = "";
    const { data: existingContact } = await supabase
      .from("contacts")
      .select("id")
      .eq("account_id", accountId)
      .eq("phone", cleanPhone)
      .maybeSingle();

    if (existingContact) {
      contactId = existingContact.id;
      if (name && name.trim() !== "" && name.trim() !== cleanPhone) {
        await supabase
          .from("contacts")
          .update({ name: name.trim(), updated_at: new Date().toISOString() })
          .eq("id", contactId);
      }
    } else {
      const { data: newContact, error: cErr } = await supabase
        .from("contacts")
        .insert({
          account_id: accountId,
          user_id: user.id,
          name,
          phone: cleanPhone,
        })
        .select("id")
        .single();
      if (cErr) throw cErr;
      contactId = newContact.id;
    }

    // 2b. Automatically assign Physical Club or Virtual Club tag to contact
    try {
      const targetTagName = isVirtual ? 'Virtual Club' : 'Physical Club';
      const oppositeTagName = isVirtual ? 'Physical Club' : 'Virtual Club';

      const { data: tagsData } = await supabase
        .from('tags')
        .select('id, name')
        .eq('account_id', accountId)
        .in('name', ['Physical Club', 'Virtual Club']);

      if (tagsData && tagsData.length > 0) {
        const targetTag = tagsData.find(t => t.name.toLowerCase() === targetTagName.toLowerCase());
        const oppositeTag = tagsData.find(t => t.name.toLowerCase() === oppositeTagName.toLowerCase());

        if (oppositeTag) {
          await supabase.from('contact_tags').delete().eq('contact_id', contactId).eq('tag_id', oppositeTag.id);
        }
        if (targetTag) {
          await supabase.from('contact_tags').upsert({ contact_id: contactId, tag_id: targetTag.id }, { onConflict: 'contact_id,tag_id' });
        }
      }
    } catch (tagErr) {
      console.error('[manual-booking] Error assigning club tag:', tagErr);
    }

    // 3. Handle Custom Field for Weight
    if (weight) {
      let weightFieldId = "";
      const { data: existingField } = await supabase
        .from("custom_fields")
        .select("id")
        .eq("account_id", accountId)
        .eq("field_name", "Weight")
        .maybeSingle();

      if (existingField) {
        weightFieldId = existingField.id;
      } else {
        const { data: newField, error: fErr } = await supabase
          .from("custom_fields")
          .insert({
            account_id: accountId,
            user_id: user.id,
            field_name: "Weight",
            field_type: "text",
          })
          .select("id")
          .single();
        if (fErr) throw fErr;
        weightFieldId = newField.id;
      }

      await supabase
        .from("contact_custom_values")
        .upsert({
          contact_id: contactId,
          custom_field_id: weightFieldId,
          value: weight,
        }, { onConflict: "contact_id,custom_field_id" });
    }

    // 3b. Handle Custom Field for Goal
    if (goal) {
      let goalFieldId = "";
      const { data: existingField } = await supabase
        .from("custom_fields")
        .select("id")
        .eq("account_id", accountId)
        .eq("field_name", "Goal")
        .maybeSingle();

      if (existingField) {
        goalFieldId = existingField.id;
      } else {
        const { data: newField, error: fErr } = await supabase
          .from("custom_fields")
          .insert({
            account_id: accountId,
            user_id: user.id,
            field_name: "Goal",
            field_type: "text",
          })
          .select("id")
          .single();
        if (fErr) throw fErr;
        goalFieldId = newField.id;
      }

      await supabase
        .from("contact_custom_values")
        .upsert({
          contact_id: contactId,
          custom_field_id: goalFieldId,
          value: goal,
        }, { onConflict: "contact_id,custom_field_id" });
    }

    // 4. Find or Create Deal
    const { data: pipeline } = await supabase
      .from("pipelines")
      .select("id")
      .eq("account_id", accountId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const pipelineId = pipeline?.id;
    const bookingStageId = "4e40d8e6-8670-48e1-9e84-94728ade1640";

    let dealId = "";
    if (pipelineId) {
      const { data: existingDeal } = await supabase
        .from("deals")
        .select("id")
        .eq("contact_id", contactId)
        .eq("pipeline_id", pipelineId)
        .maybeSingle();

      if (existingDeal) {
        dealId = existingDeal.id;
        await supabase
          .from("deals")
          .update({
            expected_close_date: apptDate.toISOString(),
            stage_id: bookingStageId,
            status: "open",
            updated_at: new Date().toISOString(),
            title: name,
          })
          .eq("id", dealId);
      } else {
        const { data: newDeal, error: dErr } = await supabase
          .from("deals")
          .insert({
            account_id: accountId,
            user_id: user.id,
            pipeline_id: pipelineId,
            stage_id: bookingStageId,
            contact_id: contactId,
            title: name,
            status: "open",
            expected_close_date: apptDate.toISOString(),
          })
          .select("id")
          .single();
        if (dErr) throw dErr;
        dealId = newDeal.id;
      }
    }

    // 5. Cleanup existing pending followups for this contact
    await supabase
      .from("scheduled_followups")
      .delete()
      .eq("contact_id", contactId)
      .eq("status", "pending");

    // 6. Generate and Queue new followups directly
    const offsets = [-2, -1, 0, 1, 2, 4, 7, 15, 30];
    const physicalTemplates: Record<string, string> = {
      "-2": "appointment_reminder_2d",
      "-1": "appointment_reminder_1d",
      "0": "appointment_reminder_today",
      "1": "noshow_followup_day_1",
      "2": "noshow_followup_day_2",
      "4": "noshow_followup_day_4n",
      "7": "noshow_followup_day_7",
      "15": "noshow_followup_day_15",
      "30": "noshow_followup_day_30"
    };

    const virtualTemplates: Record<string, string> = {
      "-2": "virtual_session_reminder_2d",
      "-1": "virtual_session_reminder_1d",
      "0": "virtual_session_reminder_today",
      "1": "virtual_noshow_followup_day_1",
      "2": "virtual_noshow_followup_day_2",
      "4": "virtual_noshow_followup_day_4",
      "7": "virtual_noshow_followup_day_7",
      "15": "virtual_noshow_followup_day_15",
      "30": "virtual_noshow_followup_day_30"
    };

    const templatesMap = isVirtual ? virtualTemplates : physicalTemplates;
    const sessionType = isVirtual ? "virtual" : "physical";

    const followupRows = [];
    const now = new Date();

    for (const offset of offsets) {
      const targetDate = new Date(apptDate);
      targetDate.setDate(targetDate.getDate() + offset);
      
      // Virtual sessions at 7 PM (13:30 UTC), Physical sessions in morning (00:30 UTC)
      if (isVirtual) {
        targetDate.setUTCHours(13, 30, 0, 0);
      } else {
        targetDate.setUTCHours(0, 30, 0, 0);
      }

      if (targetDate > now) {
        followupRows.push({
          account_id: accountId,
          contact_id: contactId,
          deal_id: dealId || null,
          appointment_date: apptDate.toISOString(),
          followup_type: offset < 1 ? "reminder" : "no-show",
          session_type: sessionType,
          day_offset: offset,
          template_name: templatesMap[offset.toString()],
          scheduled_for: targetDate.toISOString(),
          status: "pending",
        });
      }
    }

    if (followupRows.length > 0) {
      const { error: insErr } = await supabase
        .from("scheduled_followups")
        .insert(followupRows);
      if (insErr) throw insErr;
    }

    // 7. Construct Remark string (Category + Mobile number + Weight + Goal) for Smriti & Notion
    const remarkParts = [`Category: ${bookingCategory}`, `Mobile: ${cleanPhone}`];
    if (weight) remarkParts.push(`Weight: ${weight}kg`);
    if (goal) remarkParts.push(`Goal: ${goal}`);
    const remarkString = remarkParts.join(', ');

    // 7b. Notify n8n to sync this booking with Notion
    let n8nUrl = 'http://n8n:5678/webhook/supabase-deal-webhook';
    if (process.env.NODE_ENV === 'development') {
      n8nUrl = 'http://localhost:5678/webhook/supabase-deal-webhook';
    }

    const payload = {
      type: 'INSERT',
      table: 'deals',
      schema: 'public',
      record: {
        id: dealId,
        contact_id: contactId,
        stage_id: bookingStageId,
        expected_close_date: apptDate.toISOString(),
        title: name,
        status: 'open',
        remark: remarkString,
        phone: cleanPhone,
        weight: weight || null,
        goal: goal || null
      }
    };

    try {
      await fetch(n8nUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
    } catch (webhookErr) {
      console.error('[manual-booking-api] Failed to notify n8n webhook:', webhookErr);
    }

    return NextResponse.json({ success: true, dealId });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
