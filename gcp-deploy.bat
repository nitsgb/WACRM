@echo off
setlocal enabledelayedexpansion

echo ==========================================================
echo   WellnessCRM GCP Cloud Run Deployment Automation Script
echo ==========================================================
echo.
echo This script will build your Next.js project on Google Cloud
echo and deploy it as a free serverless container to Cloud Run.
echo.

:: 1. Ask for credentials
set /p PROJECT_ID="Step 1: Enter your Google Cloud Project ID: "
if "%PROJECT_ID%"=="" (
    echo.
    echo [ERROR] GCP Project ID cannot be empty.
    pause
    exit /b 1
)

set REGION=asia-south1
set /p REGION="Step 2: Enter Region for hosting [default: asia-south1 (Mumbai)]: "

echo.
echo Checking environment status...
if not exist ".env.local" (
    echo [ERROR] No .env.local file found in the root directory!
    echo Please make sure your Supabase and Meta configuration values are set.
    pause
    exit /b 1
)

:: 2. Set active project
echo.
echo [1/4] Configuring active gcloud project to: %PROJECT_ID%...
call gcloud config set project %PROJECT_ID%
if errorlevel 1 (
    echo [ERROR] Failed to set gcloud project. Make sure the Google Cloud SDK is installed
    echo and you have authenticated by running: gcloud auth login
    pause
    exit /b 1
)

:: 3. Create Artifact Registry Repository
echo.
echo [2/4] Creating Artifact Registry repository 'wacrm-repo' if not exists...
call gcloud artifacts repositories create wacrm-repo --repository-format=docker --location=%REGION% --description="WellnessCRM Registry" --quiet 2>nul
echo Repository check completed.

:: 4. Build Docker container via Cloud Build
echo.
echo [3/4] Submitting build to Google Cloud Build (this may take 2-4 minutes)...
call gcloud builds submit --tag %REGION%-docker.pkg.dev/%PROJECT_ID%/wacrm-repo/nits-crm:latest .
if errorlevel 1 (
    echo [ERROR] Cloud Build failed. Please verify that Cloud Build API is enabled in your GCP project.
    pause
    exit /b 1
)

:: 5. Read Env vars from .env.local and merge into set-env-vars format
echo.
echo [4/4] Reading variables from .env.local...
set ENV_VARS=
for /f "usebackq delims=" %%x in (".env.local") do (
    set line=%%x
    set firstchar=!line:~0,1!
    if not "!firstchar!"=="#" if not "!line!"=="" (
        if "!ENV_VARS!"=="" (
            set ENV_VARS=!line!
        ) else (
            set ENV_VARS=!ENV_VARS!,!line!
        )
    )
)

:: 6. Deploy to Cloud Run
echo Deploying container to Google Cloud Run...
call gcloud run deploy nits-crm ^
  --image %REGION%-docker.pkg.dev/%PROJECT_ID%/wacrm-repo/nits-crm:latest ^
  --platform managed ^
  --region %REGION% ^
  --allow-unauthenticated ^
  --set-env-vars "%ENV_VARS%" ^
  --quiet

if errorlevel 1 (
    echo [ERROR] Cloud Run deployment failed.
    pause
    exit /b 1
)

echo.
echo ==============================================================
echo 🚀 SUCCESS: WellnessCRM is live on Google Cloud Run!
echo ==============================================================
echo.
echo You can view your deployment url in your Google Cloud Run Console.
echo Use the HTTPS URL provided there in your Meta developer portal
echo to direct webhook requests!
echo.
pause
