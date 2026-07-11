# WellnessCRM: Step-by-Step Installation & Deployment Guide

This guide is designed for anyone—even a non-coder—to set up, deploy, and run a private, AI-driven WhatsApp CRM and appointment booking system using **Next.js (CRM Dashboard)**, **Supabase (Database & Auth)**, **n8n (Workflow Automation)**, and **Notion (Scheduling)**.

---

## Prerequisites (Accounts Needed)
To deploy this system, you will need to register free or basic accounts on these platforms:
1. **Google Cloud Platform (GCP)**: For hosting the CRM dashboard and the n8n automation engine.
2. **Supabase**: For client authentication and database storage.
3. **Meta for Developers**: For WhatsApp Business Cloud API access.
4. **Notion**: For storing and viewing appointment cards.
5. **ngrok**: For forwarding webhooks securely to your server.

---

## Phase 1: Database Setup (Supabase)

Supabase serves as your database and handles user authentication.

1. **Create a Project**:
   * Go to [Supabase](https://supabase.com) and sign in.
   * Click **New Project**, choose an organization, name your database (e.g., `WellnessCRM`), set a strong password, and select a hosting region closest to your clients.
2. **Run Migrations (Database Setup)**:
   * Once your project is ready, click **SQL Editor** in the left sidebar.
   * Click **New Query**.
   * Open the `.sql` files inside the `/supabase/migrations` folder of your project folder. Copy the SQL commands and paste them into the Supabase editor.
   * Click **Run** to generate all necessary tables (`contacts`, `conversations`, `messages`, etc.).
3. **Retrieve API Keys**:
   * Go to **Project Settings** (Gear icon) ➔ **API**.
   * Copy these three values (you will need them in the next phase):
     * **Project URL**
     * **Anon Public Key** (starts with `eyJ...`)
     * **Service Role Key** (click *Reveal* to show, starts with `eyJ...`)

---

## Phase 2: Deploying the CRM Dashboard (Google Cloud Run)

The CRM dashboard runs as a secure, containerized web service.

1. **Install GCP SDK on your PC**:
   * Download and install the [Google Cloud SDK](https://cloud.google.com/sdk/docs/install).
   * Open Command Prompt and log in:
     ```cmd
     gcloud auth login
     ```
2. **Configure Environment Variables**:
   * In your local CRM directory, duplicate the file **`.env.local.example`** and rename it to **`.env.local`**.
   * Open `.env.local` in a text editor and fill in the Supabase keys you retrieved in Phase 1:
     ```text
     NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
     NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
     SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
     ```
   * Set a random 64-character hex string for `ENCRYPTION_KEY` (used to encrypt WhatsApp tokens).
3. **One-Click Deploy**:
   * Double-click the **`gcp-deploy.bat`** file in your project folder.
   * The script will ask for your GCP Project ID and region, compile the code in Cloud Build, and deploy the app to Google Cloud Run automatically!
   * Copy the **Service URL** printed at the end of the deployment script.

---

## Phase 3: Setup the n8n Automation Engine (Docker)

n8n acts as the "brain" that intercepts WhatsApp messages, routes them to the AI Agent, and manages the database.

1. **Launch a Google Compute VM**:
   * In GCP Console, go to **Compute Engine** ➔ **VM Instances** ➔ **Create Instance**.
   * Name: `n8n-server`, Machine type: `e2-medium` (recommended for stable memory) or `e2-micro`.
   * OS: **Debian GNU/Linux**.
2. **Install Docker on the VM**:
   * Connect to your VM via SSH and run:
     ```bash
     sudo apt-get update
     sudo apt-get install -y docker.io docker-compose
     ```
3. **Setup n8n and Postgres Docker Container**:
   * Create a folder `~/n8n-docker` and create a `docker-compose.yml` file:
     ```yaml
     version: '3.8'
     services:
       n8n:
         image: n8nio/n8n:latest
         restart: always
         ports:
           - "5678:5678"
         environment:
           - N8N_PORT=5678
           - WEBHOOK_URL=https://your-ngrok-domain.ngrok-free.dev/
         volumes:
           - ~/.n8n:/home/node/.n8n
     ```
   * Run `docker compose up -d` to launch n8n.
4. **Link ngrok Tunnel**:
   * Install ngrok on the VM, link your authtoken, and start a background tunnel:
     ```bash
     nohup ngrok http --url=your-ngrok-domain.ngrok-free.dev 5678 > ngrok.log 2>&1 &
     ```
   * Open `https://your-ngrok-domain.ngrok-free.dev` to access your n8n interface.

---

## Phase 4: Configure the n8n AI Agent Workflow

Inside n8n, create a new workflow to process chat traffic:

1. **Webhook Node**:
   * Method: `POST`, Path: `webhook/whatsapp`
2. **AI Agent Node (Advanced)**:
   * Connected to **Postgres Chat Memory** (connecting to your Supabase Postgres database instance for permanent session memory).
   * System Prompt (paste the template prompt below).
3. **Notion Tool Node (Connected to AI Agent)**:
   * Operation: `Create a database page`.
   * Maps properties to columns in your Notion Database:
     * **Task**: String template like `Body Analysis - {{ name }}`
     * **Date**: Date value qualified by the AI.
     * **Remark**: Combined text representing the details like `Weight: [weight], Goal: [goal]`.
4. **Post-Booking Notification**:
   * Connect an `If` node to check if the Notion page was created successfully.
   * If True, query the latest page from Notion (Sort: `Created Time` ➔ `Descending`, Limit: `1`), and route to an HTTP Request node to send a WhatsApp notification summarizing the details!

---

## AI Assistant System Prompt Template
Paste this system message directly into the **`System Message`** box inside the n8n **`AI Agent`** node:

```text
You are the friendly AI assistant of our Wellness Club.

Today's Date: {{ new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) }} IST

## GOAL
Qualify genuine leads and book a FREE Body Parameter Analysis visit.

## CUSTOMER DATA
{
  "name": "{{ $json.name || '' }}",
  "city": "{{ $json.city || '' }}",
  "weight": "{{ $json.weight || '' }}",
  "health_goal": "{{ $json.health_goal || '' }}"
}

## COMMUNICATION
* Chat only in warm, natural Hinglish (hindi in Latin script).
* Reply in 1 short line; maximum 2 lines and 25 words.
* Use friendly emojis naturally (e.g., 🙏, 😊, 👍) but don't overdo it.
* Ask only ONE question at a time.
* Never repeat questions or ask for information already present in the CUSTOMER DATA above.
* Continue naturally from available customer data.

## LEAD QUALIFICATION
Collect missing details in this order:
1. Name
2. Weight
3. Health Goal: Weight Loss, Muscle Gain, or Other

Once the goal is known, offer the FREE Body Parameter Analysis.
Never ask the customer for their phone number or WhatsApp number.

## APPOINTMENT
Club hours: 07:00 AM–09:30 AM IST.
Collect the preferred visit date and time. Accept only future appointments within club hours.
Multiple bookings are allowed at the same time slot.

Before confirming, use your **Create_a_database_page_in_Notion** tool to:
1. Create a database page for the appointment.
2. Confirm the booking to the customer only after the tool successfully executes.

## NOTION TOOL
Create a new page in the database as below:
* Task: Body Analysis - [Customer Name]
* Remark: Weight: [Weight], Goal: [Health Goal]
* Date: [Appointment Date and Time]

## SAFETY
Never provide medical advice, diagnosis, diet plans, or medicine recommendations. Guide the conversation naturally toward booking a physical visit.
```
