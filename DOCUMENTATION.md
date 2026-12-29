# Zero-Login NAAC / NBA Accreditation Evidence Agent — Complete Documentation

This document explains the entire **Zero-Login NAAC / NBA Accreditation Evidence Agent** platform—its purpose, architecture, workflows, database design, API endpoints, frontend pages, security model, external integrations, and step-by-step setup guide.

> **Backend runtime:** the API is Node.js/Express. Portal CRUD, authentication, department scoping, local uploads, review workflows, dashboards, and reports are implemented. WhatsApp webhook verification, inbound message-event storage, authenticated Meta token diagnostics, and an authenticated outbound text-message endpoint are implemented. WhatsApp media ingestion and automatic evidence creation/reminders are not. OCR/LLM extraction and Cloudinary file transfer are also pending; uploaded evidence requires manual review.

---

## 1. What This Project Solves

Engineering colleges collect thousands of accreditation documents every academic year (event photos, circulars, attendance sheets, certificates, seminar/workshop reports, research papers, placement records, MoUs, FDPs, and industry interaction records). Usually, these sit scattered across WhatsApp groups, phones, and personal drives.

This platform is designed to support that lifecycle:
- **Faculty Submission**: Staff can upload evidence through the portal. WhatsApp webhook events can currently be received and recorded, but WhatsApp files are not yet imported as evidence.
- **Automated Understanding (planned)**: OCR and a configurable Vision LLM are part of the product design, but this processing pipeline is not implemented in the Node.js backend yet.
- **Configurable Criteria**: Admin/IQAC can manage **NAAC**, **NBA**, and **NIRF** criteria in MongoDB. Automatic mapping of extracted content to criteria is pending the OCR/AI pipeline.
- **Missing Document Tracking**: Tracks missing document records against configurable institutional requirements. Reminder attempts are logged, but outbound WhatsApp reminders are not yet sent.
- **Governance & Reporting**: Provides a clean React dashboard for **Admin**, **Principal**, **IQAC Coordinator**, and **Department Coordinator** roles with approvals, analytics, and Excel/PDF exports.

---

## 2. User Roles & Access Control

| Role | Portal Login Required? | Key Capabilities |
| --- | --- | --- |
| **Admin** | Yes (JWT) | Full institutional control: manage departments, users, academic years, criteria, WhatsApp/AI/Cloudinary settings, approvals, and audit logs. |
| **Principal** | Yes (JWT) | View institution-wide dashboards, department performance, pending approvals, analytics, and reports. |
| **IQAC Coordinator** | Yes (JWT) | Review all submitted evidence, inspect AI metadata and suggestions, approve/reject/request corrections, manage missing documents & reminders, configure criteria, export reports. |
| **Department Coordinator** | Yes (JWT) | Scoped strictly to their own department: view department evidence, track faculty submissions, monitor pending approvals and missing documents. |
| **Faculty** | No portal role | Faculty WhatsApp numbers can be registered in the portal. Zero-login WhatsApp evidence submission and automated replies are planned, not currently implemented. |

---

## 3. High-Level System Architecture

```mermaid
flowchart LR
    Faculty["Faculty (WhatsApp Mobile)"] -->|Photo / PDF / Caption| WA["Meta WhatsApp Cloud API"]
    WA -->|Webhook POST| API["Express Backend"]
    Staff["Admin / Principal / IQAC / Coordinator"] -->|HTTPS / JWT| UI["React + Tailwind Dashboard"]
    UI -->|Axios REST API| API
    API -->|MongoDB Node.js Driver| DB[("MongoDB")]
    API -->|Private file storage| Disk["backend/storage/"]
    API -. future integration .-> OCR["OCR / Vision LLM"]
    API -. future integration .-> WA
```

### Technology Stack
- **Frontend**: React 18, Vite, React Router DOM, Axios, Tailwind CSS, Recharts, Lucide React
- **Backend**: Node.js, Express 5, MongoDB Node.js Driver, JWT (`jsonwebtoken`), `bcryptjs`, Multer
- **Database**: MongoDB
- **Reports**: `xlsx` (Excel `.xlsx`), `pdfkit` (PDF `.pdf`)
- **External Integrations**: Meta WhatsApp Cloud API, Cloudinary

---

## 4. Folder & File Structure

```text
agent/
├── backend/
│   ├── server.js                       # Express API, MongoDB connection, auth, routes, file storage
│   ├── scripts/seed.js                 # Idempotent demo data seeder
│   ├── package.json                    # Node dependencies and scripts
│   ├── .env.example
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/client.js                # Axios instance with JWT interceptor & error helper
│   │   ├── context/AuthContext.jsx      # Login, logout, token verification, role helper
│   │   ├── components/                  # Layout, Sidebar, Topbar, ProtectedRoute, Modal, StatCard, StatusBadge, etc.
│   │   ├── pages/                       # All 11 application pages
│   │   ├── App.jsx                      # React Router route definitions
│   │   ├── main.jsx
│   │   └── index.css                    # Tailwind layers & corporate utility classes
│   ├── package.json
│   ├── vite.config.js                   # Dev proxy for /api -> http://127.0.0.1:8000
│   ├── tailwind.config.js               # Navy/slate enterprise color palette
│   └── .env.example
├── docker-compose.yml                   # MongoDB + Backend + Frontend services
├── README.md                            # Quick start guide
└── DOCUMENTATION.md                     # This comprehensive guide
```

---

## 5. End-to-End Workflows

### A. Planned Zero-Login WhatsApp Submission Workflow

The sequence below is the intended future workflow, not current behavior. Today the webhook verifies and stores incoming message events only; it does not download media, create evidence, run OCR/AI, or send replies.

```mermaid
sequenceDiagram
    participant F as Faculty (WhatsApp)
    participant M as Meta Cloud API
    participant B as Express Webhook
    participant DB as MongoDB
    participant BG as BackgroundTask Pipeline
    participant AI as OCR / Vision LLM
    participant C as Cloudinary

    F->>M: Sends PDF / Image + Caption
    M->>B: POST /api/whatsapp/webhook
    B->>B: Verify X-Hub-Signature-256
    B->>DB: Deduplicate message_id
    B->>DB: Match sender phone in faculty collection
    B->>M: Download media attachment
    B->>B: Validate size, MIME, magic bytes
    B->>DB: Insert evidence record (status: queued)
    B-->>BG: Dispatch process_evidence_async()
    B-->>M: 200 OK ("accepted") immediately
    M->>F: "Received your evidence (EV-...). Analyzing..."

    BG->>AI: Extract text (OCR) + structured JSON (LLM)
    BG->>DB: Match configurable NAAC/NBA/NIRF criteria
    BG->>DB: Detect missing documents from activity rules
    BG->>C: Upload authenticated asset (if configured)
    BG->>DB: Update evidence & upsert missing_documents
    BG->>M: Send follow-up listing missing documents
    M->>F: "Still required: 1. Attendance Sheet..."
```

### B. IQAC Approval Workflow
1. Evidence arrives (via WhatsApp or web upload) with `approval_status = "pending"`.
2. **AI suggestions are never treated as officially verified.**
3. An **Admin** or **IQAC Coordinator** opens **Approvals** or **Evidence Details**.
4. They preview the PDF/image (fetched securely through authenticated Blob requests—no public URLs), inspect OCR text, AI confidence, and suggested criteria.
5. They choose **Approve**, **Request Corrections**, or **Reject** with remarks.
6. The decision is stored in `approvals`, `notifications`, and `audit_logs`, and verified criteria flags are updated.

### C. Missing Document Detection & Reminders
1. Activity requirements are stored dynamically in `integration_settings.activity_requirements` (for example, `Workshop` might require `event_circular`, `attendance_sheet`, `event_photos`, `event_report`, and `feedback_report`).
2. When an evidence submission has fewer document types than required, a record is created in `missing_documents`.
3. From **Missing Documents**, coordinators can:
   - Click **Remind** to trigger a WhatsApp follow-up message (every attempt and outcome is logged in `reminder_history`).
   - Click **Received** to mark the record `resolved` and sync it back to the evidence record.

---

## 6. MongoDB Database Collections

All indexes are created automatically on startup by `ensureIndexes()` in [server.js](backend/server.js).

| Collection | Purpose | Key Unique / Indexed Fields |
| --- | --- | --- |
| `users` | Dashboard user accounts & roles | `email` (unique), `role`, `department_id` |
| `departments` | Academic departments & targets | `code` (unique), `name` |
| `faculty` | Registered WhatsApp senders (zero-login) | `whatsapp_number` (unique), `department_id`, `email` |
| `evidence` | Core evidence records & AI metadata | `evidence_code` (unique), `department_id`, `academic_year`, `approval_status`, `processing_status`, `file_hashes` |
| `activities` | Institutional activity records | `department_id`, `academic_year`, `activity_type` |
| `accreditation_criteria` | Configurable NAAC/NBA/NIRF criteria | `(framework, code, academic_year)` (unique) |
| `missing_documents` | Incomplete evidence tracking & reminders | `evidence_id`, `department_id`, `follow_up_status` |
| `approvals` | Approval/rejection audit history | `evidence_id`, `reviewed_by` |
| `notifications` | In-app notifications for dashboard users | `recipient_id`, `is_read` |
| `academic_years` | Academic year list & active flag | `label` (unique) |
| `audit_logs` | System-wide immutable activity log | `created_at`, `actor_id`, `(entity_type, entity_id)` |
| `integration_settings` | Institution, AI, WhatsApp, Drive & rules | `key` (unique) |
| `whatsapp_messages` | Duplicate message prevention & delivery status | `message_id` (unique), `sender_phone` |

---

## 7. Backend REST API Reference

Base prefix: `/api` (Interactive Swagger UI available at `http://127.0.0.1:8000/docs`)

### Health & Auth
- `GET /api/health` — Service health check
- `POST /api/auth/login` — Authenticate and receive JWT token
- `GET /api/auth/me` — Get current logged-in user
- `POST /api/auth/change-password` — Update own password
- `POST /api/auth/forgot-password` — Log a password reset request for the administrator

### Users (Admin only)
- `GET /api/users` — List users
- `POST /api/users` — Create user
- `PUT /api/users/{user_id}` — Update user / role / password
- `DELETE /api/users/{user_id}` — Delete user

### Departments & Faculty
- `GET /api/departments` — List departments with live evidence metrics
- `POST /api/departments` (Admin) — Create department
- `PUT /api/departments/{dept_id}` (Admin) — Update department
- `DELETE /api/departments/{dept_id}` (Admin) — Delete department
- `GET /api/faculty` — List faculty with submission & pending doc counts
- `POST /api/faculty` (Admin/IQAC) — Register faculty WhatsApp number
- `PUT /api/faculty/{faculty_id}` (Admin/IQAC) — Update faculty
- `GET /api/faculty/{faculty_id}/submissions` — View faculty submission history
- `DELETE /api/faculty/{faculty_id}` (Admin/IQAC) — Remove faculty

### Evidence
- `GET /api/evidence` — Paginated search & filter (`search`, `department_id`, `academic_year`, `evidence_type`, `framework`, `criterion`, `approval_status`)
- `POST /api/evidence/upload` — Multipart file upload with validation; uploaded evidence is available for manual review (AI/OCR processing is pending)
- `GET /api/evidence/{evidence_id}` — Detailed evidence record
- `PUT /api/evidence/{evidence_id}` (Admin/IQAC) — Update metadata/criteria/types
- `POST /api/evidence/{evidence_id}/reprocess` (Admin/IQAC) — Re-run async AI/OCR pipeline
- `GET /api/evidence/{evidence_id}/files/{doc_id}` — Authenticated inline preview or download (`?download=true`)
- `DELETE /api/evidence/{evidence_id}` (Admin/IQAC) — Delete record and local files

### WhatsApp Cloud API
- `GET /api/whatsapp/webhook` — Meta webhook verification (`hub.mode`, `hub.verify_token`, `hub.challenge`)
- `POST /api/whatsapp/webhook` — Validates and stores inbound WhatsApp message events; it does not download media or create evidence records
- `GET /api/whatsapp/diagnostics` (Admin/IQAC) — Makes a live, read-only Meta Graph API request using `process.env.WHATSAPP_ACCESS_TOKEN`; returns sanitized HTTP status, phone number ID, diagnosis, and Meta error code/message. It never sends a message. The diagnostic and send routes do not use tokens stored in Admin Settings.
- `POST /api/whatsapp/send` (Admin/IQAC) — Sends an explicitly requested text message through the Meta messages API. This endpoint sends a real message.
- `GET /api/whatsapp/status` (Admin/IQAC) — Integration status & recent webhook messages

### Approvals, Missing Docs & Notifications
- `GET /api/approvals/pending` — Pending/correction-requested queue
- `POST /api/approvals/{evidence_id}/decision` (Admin/IQAC) — Approve / Reject / Request Corrections
- `GET /api/approvals/history` — Recent review decisions
- `GET /api/missing-documents` — List missing document alerts
- `POST /api/missing-documents/{record_id}/remind` (Admin/IQAC) — Record a reminder attempt; outbound WhatsApp sending is pending
- `PUT /api/missing-documents/{record_id}` (Admin/IQAC) — Update or mark resolved
- `GET /api/notifications` — List notifications
- `POST /api/notifications/{notification_id}/read` — Mark notification read

### Criteria, Dashboard, Reports, Activities & Settings
- `GET /api/criteria`, `POST /api/criteria`, `PUT /api/criteria/{id}`, `DELETE /api/criteria/{id}` — Configurable NAAC/NBA/NIRF criteria
- `GET /api/dashboard/summary` — All KPIs, 5 chart datasets, recent submissions, missing docs, activity feed
- `GET /api/reports/summary` — JSON report preview (`report_type`: `overall`, `department`, `criteria`, `approved`, `missing`)
- `GET /api/reports/export` — Download report as Excel (`?format=excel`) or PDF (`?format=pdf`)
- `GET /api/activities` & `GET /api/activities/audit-logs` — Activities & audit logs
- `GET /api/settings`, `PUT /api/settings` (Admin), `GET/POST/DELETE /api/settings/academic-years`

---

## 8. Frontend Pages Guide

| Route | Page File | What It Does |
| --- | --- | --- |
| `/login` | [LoginPage.jsx](frontend/src/pages/LoginPage.jsx) | JWT login, show/hide password, forgot password request, role-based redirect |
| `/` | [DashboardPage.jsx](frontend/src/pages/DashboardPage.jsx) | KPI cards, charts, recent submissions, and audit feed |
| `/evidence` | [EvidencePage.jsx](frontend/src/pages/EvidencePage.jsx) | Search, filters, paginated repository, and multi-file upload |
| `/evidence/:id` | [EvidenceDetailPage.jsx](frontend/src/pages/EvidenceDetailPage.jsx) | Metadata, authenticated file preview/download, and review controls |
| `/approvals` | [ApprovalsPage.jsx](frontend/src/pages/ApprovalsPage.jsx) | Pending review queue with approval/correction/rejection controls |
| `/missing-documents` | [MissingDocumentsPage.jsx](frontend/src/pages/MissingDocumentsPage.jsx) | Missing document tracker, reminder attempt, mark received, reminder history |
| `/departments` | [DepartmentsPage.jsx](frontend/src/pages/DepartmentsPage.jsx) | Department CRUD with progress and evidence/faculty counts |
| `/faculty` | [FacultyPage.jsx](frontend/src/pages/FacultyPage.jsx) | Faculty WhatsApp registry with submission stats |
| `/criteria` | [CriteriaPage.jsx](frontend/src/pages/CriteriaPage.jsx) | Configurable NAAC, NBA, and NIRF criteria management |
| `/reports` | [ReportsPage.jsx](frontend/src/pages/ReportsPage.jsx) | Report preview and Excel/PDF export |
| `/settings` | SettingsPage.jsx | Integration health indicators, institution config, AI provider, WhatsApp, Cloudinary & academic years |

---

## 9. Security & Design Highlights

- **No Public File URLs**: Documents are stored locally for processing and as authenticated Cloudinary assets, then served through the authenticated, department-scoped `GET /api/evidence/{id}/files/{doc_id}` endpoint with `X-Content-Type-Options: nosniff`.
- **Strict File Validation**: Enforces file size limits, allowed MIME types, magic-byte signature verification (PDF/JPEG/PNG/WEBP), filename sanitization, and executable extension blocking.
- **Webhook Protection**: Verifies Meta `X-Hub-Signature-256` HMAC signatures (when `WHATSAPP_APP_SECRET` is configured) and deduplicates `message_id` in MongoDB.
- **Zero-Trust AI**: AI outputs are validated and strictly instructed never to invent missing fields (returns `null` when unknown). AI criteria suggestions are marked `verified_by_reviewer: false` until approved by an IQAC coordinator.
- **Secret Handling**: API keys, tokens, and verify tokens are never hardcoded or exposed to the frontend; `/api/settings` masks secrets as `••••••••`.
- **Explicit Demo Data**: The `scripts/seed.js` seeder marks demo users and faculty with `is_demo: true`.

---

## 10. Setup, Running & Environment Variables

### Step 1: Start MongoDB
```bash
docker compose up -d mongodb
```
*(Alternatively, use a local MongoDB service or a MongoDB Atlas connection string.)*

### Step 2: Run Backend
```bash
cd backend
npm install
cp .env.example .env              # Configure MONGODB_URI, SECRET_KEY, and optional integrations
npm run seed                      # Creates demo users, departments, faculty, and criteria
npm run dev                       # Express API on port 8000
```
Health check: `http://127.0.0.1:8000/api/health`. Swagger docs are not provided by the Express API.

### Step 3: Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`**.

### Key Environment Variables (`backend/.env`)

| Variable | Purpose | Required? |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `MONGODB_DB_NAME` | Database name (default: `accreditation_evidence_db`) | Yes |
| `SECRET_KEY` | Strong random secret for signing JWTs | Yes (change in prod) |
| `AI_PROVIDER` | `openai`, `gemini`, or `disabled` | Reserved for future processing pipeline |
| `AI_API_KEY` | API key for selected Vision LLM | Reserved for future processing pipeline |
| `AI_MODEL` | e.g., `gpt-4o-mini` or `gemini-2.0-flash` | Reserved for future processing pipeline |
| `WHATSAPP_API_BASE_URL` | Meta Graph API origin (default `https://graph.facebook.com`) | Optional |
| `WHATSAPP_API_VERSION` | Supported Meta Graph API version (default `v23.0`; set a currently supported version) | Optional |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Cloud API phone ID | Diagnostics and sending |
| `WHATSAPP_ACCESS_TOKEN` | Meta Graph API bearer token with WhatsApp Business permissions | Diagnostics and sending |
| `WHATSAPP_VERIFY_TOKEN` | Token entered in Meta webhook settings | For WhatsApp |
| `WHATSAPP_APP_SECRET` | Used to verify `X-Hub-Signature-256` headers | Recommended |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | For Cloudinary storage |
| `CLOUDINARY_API_KEY` | Cloudinary API key | For Cloudinary storage |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | For Cloudinary storage |

### WhatsApp Cloud API: Setup and Test

1. Create an app at [Meta for Developers](https://developers.facebook.com/) and add the **WhatsApp** product.
2. Open **WhatsApp > API Setup**. For initial testing, use Meta's test sender and copy its **Phone number ID** and temporary **Access token**. Add your own WhatsApp number as an allowed recipient and complete Meta's verification prompt. Ensure the System User token has `whatsapp_business_management` for diagnostics and `whatsapp_business_messaging` for sending.
3. Locally, set `WHATSAPP_PHONE_NUMBER_ID` to Meta's ID (not the displayed phone number), `WHATSAPP_ACCESS_TOKEN` to the token, `WHATSAPP_VERIFY_TOKEN` to a random string you choose, and `WHATSAPP_APP_SECRET` to the app secret from **App settings > Basic** in `backend/.env`. Use a currently supported `WHATSAPP_API_VERSION` (default `v23.0`). Keep secrets private and never commit `.env`.
4. For Vercel, add the same variable names separately under the backend project's **Settings > Environment Variables**, scoped to the intended deployment environment, then redeploy. Vercel does not read the local `.env`. Use a long-lived System User token for deployment; temporary Meta tokens expire.
5. Meta must be able to reach the backend over public HTTPS. For local development, expose the backend with an HTTPS tunnel. In the Meta app's WhatsApp webhook settings, enter `https://<public-host>/api/whatsapp/webhook` as the callback URL and the same `WHATSAPP_VERIFY_TOKEN` as the verify token. Verify the callback and subscribe to the **messages** field.
6. From the allowed recipient phone, send a message to Meta's test sender. The current backend stores the incoming message event; it does not download attachments or create evidence from the message.
7. Sign in as Admin or IQAC, then call `GET /api/whatsapp/diagnostics` with the login JWT. Success means this backend actually authenticated a GET request to the configured Meta phone-number endpoint. The response never includes the token or App Secret. `GET /api/whatsapp/status` shows recent inbound events. Meta's own **Send message** control tests Meta's sender; it does not test this application's outbound endpoint.
8. To explicitly send a real text message, call `POST /api/whatsapp/send` with an Admin/IQAC JWT and JSON `{"to":"15551234567","message":"Test message"}`. Use a permitted test recipient; outside Meta's customer-service window, an approved message template is required. Do not use this endpoint for diagnostics.

Example local diagnostic request (replace the JWT; never put the Meta token in this request):

```bash
curl -H "Authorization: Bearer <admin-or-iqac-jwt>" http://127.0.0.1:8000/api/whatsapp/diagnostics
```

For deployment, run the same request against `https://<backend-domain>/api/whatsapp/diagnostics`. Configure local and Vercel environment values independently; a successful health check does not validate Meta credentials.

Register faculty recipient numbers in **Faculty Registry** in international format with country code and digits only, without `+`, spaces, or hyphens (for example, `919876543210`). This faculty phone number is separate from Meta's Phone number ID.

## 11. Current Implementation Status

### Implemented
- React portal pages for login, dashboard, evidence, approvals, missing-document tracking, departments, faculty registry, criteria, reports, and settings.
- Express API with JWT authentication, role/department access checks, MongoDB persistence, and seeded demo data.
- Portal-based evidence upload with validation and local storage, evidence metadata management, authenticated file preview/download, and manual approval/review workflows.
- Dashboard summaries, configurable criteria records, missing-document records, audit/activity views, and Excel/PDF report exports.
- WhatsApp webhook verification/signature checks, inbound event deduplication/storage, sanitized live Meta credential diagnostics, and an authenticated text-message send endpoint.

### Pending
- WhatsApp media download and processing, mapping the sender to faculty, and creating evidence records from inbound messages.
- Automatic acknowledgement messages, approved-template workflows, automatic missing-document reminder delivery, and delivery-status updates. The explicit text send endpoint does not yet support template messages.
- OCR and Vision LLM processing, automatic document classification/criteria mapping, and AI-assisted metadata extraction.
- Cloudinary file transfer; portal uploads currently use local backend storage.
- End-to-end integration testing and production deployment configuration, including a stable HTTPS webhook, persistent file storage/backups, production secrets, and replacement of demo credentials.

## 12. Demo Login Accounts (from `scripts/seed.js`)

> **Important**: Change these passwords before deploying to production.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@college.edu` | `Admin123!` |
| Principal | `principal@college.edu` | `Principal123!` |
| IQAC Coordinator | `iqac@college.edu` | `Iqac1234!` |
| Department Coordinator (CSE) | `cse.coord@college.edu` | `Coord123!` |

**Sample Registered Faculty (Zero-Login WhatsApp Numbers)**:
- `Prof. Neha Gupta` (CSE): `919876543210`
- `Dr. Vikram Singh` (ECE): `919876543211`
- `Prof. Anita Patil` (IT): `919876543212`
- `Dr. Suresh Iyer` (ME): `919876543213`

---

## 13. Common Troubleshooting

- **PowerShell blocks `npm`**: Use `npm.cmd install` / `npm.cmd run dev` instead of `npm`.
- **MongoDB ping fails on startup**: Ensure Docker Desktop is running (`docker compose up -d mongodb`) or verify your `MONGODB_URI` in `backend/.env`.
- **AI status shows `not_configured`**: Set `AI_PROVIDER` (`openai` or `gemini`) and `AI_API_KEY` in `backend/.env` or in the Admin **Settings** page.
- **OCR/AI fields remain empty**: OCR and Vision LLM processing have not yet been ported to the Node.js backend.
- **WhatsApp reminders are not sent**: Outbound WhatsApp messaging has not yet been ported; the API records reminder attempts and returns a not-configured result.
