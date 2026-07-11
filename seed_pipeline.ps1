# Read .env.local to load Supabase Key and URL
if (Test-Path ".env.local") {
    $envFile = Get-Content -Path ".env.local"
    foreach ($line in $envFile) {
        if ($line -match "^NEXT_PUBLIC_SUPABASE_URL=(.*)$") {
            $SUPABASE_URL = $Matches[1].Trim().Trim('"').Trim("'")
        }
        elseif ($line -match "^SUPABASE_SERVICE_ROLE_KEY=(.*)$") {
            $KEY = $Matches[1].Trim().Trim('"').Trim("'")
        }
    }
}

if (-not $SUPABASE_URL -or -not $KEY) {
    Write-Error "Could not load NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY from .env.local"
    exit 1
}

$PIPELINE_ID = "3cc4ee12-8ae3-4a48-8ef1-2fbec97fea37"
$STAGE_ID = "4e40d8e6-8670-48e1-9e84-94728ade1640"
$USER_ID = "bb78d465-ef34-47b3-abf6-9c8177f6b099"
$ACCOUNT_ID = "a463da9d-6fa1-4bf2-b857-446b998799c3"

$headers = @{
    "apikey" = $KEY
    "Authorization" = "Bearer $KEY"
    "Content-Type" = "application/json"
    "Prefer" = "return=representation"
}

# Contacts with appointments spread across past and future
# Format: contact_id, name, appointment_date_offset_from_today, scenario
$contacts = @(
    @{ id="72a2a921-1b03-4104-8510-17924bfebbe3"; name="Nitesh Chand";      appt_offset=5  },  # upcoming
    @{ id="fc1a0d79-8742-4669-aaba-9b7a2f9439fc"; name="Smita";             appt_offset=12 },  # upcoming
    @{ id="259a7184-5cd5-4d8b-b7f4-e3fdd0c723c0"; name="Swati";             appt_offset=-3 },  # past (some sent, some missed)
    @{ id="bf4ba7bd-920c-4894-8d83-2e78f90e79e1"; name="Michael Raphael";   appt_offset=-10},  # past (mostly sent)
    @{ id="633cfc04-2dc0-49a3-b132-945ef04b72a5"; name="Richa";             appt_offset=2  },  # very soon
    @{ id="ad696086-7628-4cd6-897f-774049c89eba"; name="Willsent Singh";    appt_offset=-7 },  # past
    @{ id="d24d2e15-0459-4d46-90ec-e8baaf0bfcc1"; name="Pritesh Chand";     appt_offset=20 },  # far future
    @{ id="cb2486bc-2eb5-47c0-8fc6-ccc302f81b63"; name="Aditi Nath Chand";  appt_offset=0  },  # today!
    @{ id="c044dda3-5655-44ff-85fe-c431adfe60e3"; name="Pratik Christ";     appt_offset=-15},  # past 
    @{ id="2f6e9018-ec66-4b99-873d-44f6efb0ce0a"; name="Dipesh Chand";      appt_offset=8  }   # upcoming
)

$day_offsets = @(-2, -1, 0, 1, 2, 4, 7, 15, 30)
$today = Get-Date

$deals_data = @()
$followups_data = @()

foreach ($c in $contacts) {
    $appt = $today.AddDays($c.appt_offset).Date.AddHours(9) # 9 AM appt

    # Create deal
    $deals_data += @{
        contact_id = $c.id
        user_id = $USER_ID
        account_id = $ACCOUNT_ID
        pipeline_id = $PIPELINE_ID
        stage_id = $STAGE_ID
        title = "Body Analysis - $($c.name)"
        status = "open"
        expected_close_date = $appt.ToString("yyyy-MM-dd")
        notes = "0"
    }

    # Create follow-ups
    foreach ($offset in $day_offsets) {
        $fu_date = $appt.AddDays($offset)
        $days_since_fu = ($today - $fu_date).TotalDays

        # Determine status based on timing
        if ($days_since_fu -gt 1) {
            # Past follow-up - randomly sent or missed
            $rand = Get-Random -Minimum 0 -Maximum 10
            if ($c.appt_offset -lt -5 -and $rand -lt 8) {
                $status = "sent"  # old appointments mostly sent
            } elseif ($c.appt_offset -lt 0 -and $rand -lt 5) {
                $status = "sent"
            } else {
                $status = "pending"  # missed (still pending, past due)
            }
        } else {
            $status = "pending"  # future = pending
        }

        $followups_data += @{
            contact_id = $c.id
            account_id = $ACCOUNT_ID
            day_offset = $offset
            scheduled_for = $fu_date.ToString("yyyy-MM-ddTHH:mm:ssZ")
            status = $status
        }
    }
}

Write-Host "Inserting $($deals_data.Count) deals..."
$body = $deals_data | ConvertTo-Json -Depth 5
$resp = Invoke-RestMethod -Uri "$SUPABASE_URL/rest/v1/deals" -Method POST -Headers $headers -Body $body
Write-Host "Deals inserted: OK"

Write-Host "Inserting $($followups_data.Count) follow-ups..."
$body2 = $followups_data | ConvertTo-Json -Depth 5
$resp2 = Invoke-RestMethod -Uri "$SUPABASE_URL/rest/v1/scheduled_followups" -Method POST -Headers $headers -Body $body2
Write-Host "Follow-ups inserted: OK"

Write-Host "Done! Dashboard is now populated."
