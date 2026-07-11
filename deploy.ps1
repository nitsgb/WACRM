# Read .env.local
$envFile = Get-Content -Path ".env.local"
$supabaseUrl = ""
$supabaseAnonKey = ""
$serviceRoleKey = ""

foreach ($line in $envFile) {
    if ($line -match "^NEXT_PUBLIC_SUPABASE_URL=(.*)$") {
        $supabaseUrl = $Matches[1].Trim()
    }
    elseif ($line -match "^NEXT_PUBLIC_SUPABASE_ANON_KEY=(.*)$") {
        $supabaseAnonKey = $Matches[1].Trim()
    }
    elseif ($line -match "^SUPABASE_SERVICE_ROLE_KEY=(.*)$") {
        $serviceRoleKey = $Matches[1].Trim()
    }
}

# Remove surrounding quotes if they exist in env file
$supabaseUrl = $supabaseUrl -replace "^`"|^'|`"$|'$", ""
$supabaseAnonKey = $supabaseAnonKey -replace "^`"|^'|`"$|'$", ""
$serviceRoleKey = $serviceRoleKey -replace "^`"|^'|`"$|'$", ""

# Create cloudbuild.yaml
$yamlContent = @"
steps:
  - name: 'gcr.io/cloud-builders/docker'
    args: [
      'build',
      '-t', 'asia-south1-docker.pkg.dev/wacrm-501707/wacrm-repo/nits-crm:latest',
      '--build-arg', 'NEXT_PUBLIC_SUPABASE_URL=$supabaseUrl',
      '--build-arg', 'NEXT_PUBLIC_SUPABASE_ANON_KEY=$supabaseAnonKey',
      '--build-arg', 'SUPABASE_SERVICE_ROLE_KEY=$serviceRoleKey',
      '.'
    ]
images:
  - 'asia-south1-docker.pkg.dev/wacrm-501707/wacrm-repo/nits-crm:latest'
"@

Set-Content -Path "cloudbuild.yaml" -Value $yamlContent
Write-Host "Created temporary cloudbuild.yaml. Submitting Cloud Build..."

# Submit build
gcloud builds submit --config cloudbuild.yaml . --project wacrm-501707

# Remove cloudbuild.yaml
Remove-Item -Path "cloudbuild.yaml"
Write-Host "Cleaned up cloudbuild.yaml."
