# Zero-Login NAAC / NBA Accreditation Evidence Agent

A full-stack college accreditation evidence management platform built with **React.js**, **Node.js/Express**, and **MongoDB**, with configurable integration settings for WhatsApp Cloud API, Vision LLM AI, OCR, and Cloudinary.

Staff can upload evidence through the portal, and the Express API supports evidence review, criteria management, reporting, and department-scoped access. The backend verifies WhatsApp webhooks, records inbound message events, provides authenticated Meta token diagnostics, and can send an explicitly requested text message. It does not import WhatsApp attachments into evidence or automatically dispatch reminders. OCR/LLM extraction is not yet implemented, so uploaded evidence requires manual review. See [DOCUMENTATION.md](DOCUMENTATION.md) for local/Vercel configuration, API usage, and testing steps.

---

## Architecture

- **`backend/`**: Express 5 + MongoDB Node.js driver + JWT RBAC + bcryptjs
  - `server.js`: REST API, authentication, department scoping, uploads, reports, and MongoDB indexes
  - `scripts/seed.js`: Seeds starter academic years, departments, demo users, faculty, and configurable criteria
- **`frontend/`**: React 18 + Vite + React Router DOM + Axios + Tailwind CSS + Recharts + Lucide React
  - Pages: Login, Dashboard, Evidence Repository, Evidence Detail (with PDF/Image preview & IQAC review), Approvals, Missing Documents, Departments, Faculty Registry, Accreditation Criteria, Reports & Exports (Excel/PDF), Settings

---

## Quick Start (Local Development)

### 1. Start MongoDB
You can use Docker Compose or a local MongoDB instance / MongoDB Atlas URI:
```bash
docker compose up -d mongodb
```

### 2. Backend Setup (Express)
```bash
cd backend
npm install
cp .env.example .env     # edit MONGODB_URI, SECRET_KEY, and optional integration settings
npm run seed
npm run dev
```
The API health check is available at `http://127.0.0.1:8000/api/health`.

### 3. Frontend Setup (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Demo Login Credentials (Created by `scripts/seed.js`)

Change these immediately before deploying to production.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@college.edu` | `Admin123!` |
| Principal | `principal@college.edu` | `Principal123!` |
| IQAC Coordinator | `iqac@college.edu` | `Iqac1234!` |
| Dept Coordinator (CSE) | `cse.coord@college.edu` | `Coord123!` |

Faculty members do **not** need dashboard accounts — register their WhatsApp numbers under **Faculty Registry**.

---

## External Integrations Configuration

All credentials are read strictly from environment variables (`backend/.env`) or Admin-managed Settings. No integration pretends to succeed when unconfigured.

### WhatsApp Cloud API (Meta Graph API)
Set in `backend/.env`:
- `WHATSAPP_API_BASE_URL` (default `https://graph.facebook.com`)
- `WHATSAPP_API_VERSION` (default `v23.0`; use a currently supported version)
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_APP_SECRET` (recommended for `X-Hub-Signature-256` verification)

Configure your Meta webhook URL to:
`https://<your-public-domain>/api/whatsapp/webhook`

Set these variables separately in the Vercel backend project's Environment Variables for production; local `.env` values are not deployed. Admin/IQAC users can validate credentials with `GET /api/whatsapp/diagnostics` and explicitly send text with `POST /api/whatsapp/send`. Diagnostics never send messages. See [DOCUMENTATION.md](DOCUMENTATION.md) for curl examples and error classifications.

### Frontend API URL
Both local Vite development and the deployed frontend default to `https://agent-azure-phi.vercel.app/api`. Set `VITE_API_BASE_URL` in a frontend environment file or the Vercel project to override it. The backend's `CORS_ORIGINS` must include the local frontend origin (`http://localhost:5173` or `http://127.0.0.1:5173`) and the deployed frontend origin.

### AI / Vision LLM Extraction
Set in `backend/.env` (or in **Settings**):
- `AI_PROVIDER`: `openai`, `gemini`, or `disabled`
- `AI_API_KEY`: Your provider API key
- `AI_MODEL`: e.g. `gpt-4o-mini` or `gemini-2.0-flash`

### OCR and AI
The Express migration does not currently run OCR or Vision LLM extraction. `AI_PROVIDER`, `AI_API_KEY`, and `AI_MODEL` are retained as configuration inputs for a future Node.js processing pipeline.

### Cloudinary
Cloudinary credentials can be entered in `backend/.env`; uploads currently use private local storage only.
# agent
