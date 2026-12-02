# Tcmd.A — Timetable Control Manage Drawbacks . Ai

Tcmd.A is a full-stack student productivity, adaptive routine management, habit tracking, and AI learning workspace powered by the **Sonal** AI assistant. It is built as an installable Progressive Web App (PWA) with real-time voice interaction, adaptive schedule recovery, personal life-memory analytics, and multi-device persistence.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Recharts, Lucide React, `vite-plugin-pwa` (Workbox)
- **Backend:** Express 4, Node.js (TypeScript via `tsx`), `ws` (WebSocket bridge for Gemini Live voice sessions)
- **Database:** PostgreSQL (Cloud SQL) via Drizzle ORM (`drizzle-orm` + `pg`) with PostgreSQL Row-Level Security (`withUserDb`)
- **Authentication:**
  - Server-side HttpOnly cookie sessions (`sonal_session` + double-submit `sonal_csrf` cookie) persisted in PostgreSQL
  - Email/password registration, salted `scrypt` hashing, HIBP password breach checking, email verification, password recovery, and RFC 6238 TOTP MFA (AES-256-GCM encrypted at rest)
  - Optional Google Sign-In via Firebase Authentication (`signInWithPopup` on client + `firebase-admin` ID token verification on `POST /api/auth/google`)
- **AI Providers:** Google Gemini (`@google/genai` — primary assistant, adaptive scheduling, structured roadmaps, study notes, grounded lecture search, and Live Voice WebSocket), with optional Anthropic Claude and xAI Grok support

## Prerequisites

- **Node.js** `>= 22.x`
- **PostgreSQL** database (e.g., Cloud SQL or local PostgreSQL instance)
- **Google Gemini API Key** (`GEMINI_API_KEY`) for AI features

## Installation

1. Clone the repository and install dependencies:

```bash
npm install
```

2. Create your local environment file from the template:

```bash
cp .env.example .env
```

3. Populate `.env` with your local credentials (never commit `.env` to version control).

4. Push the Drizzle schema to PostgreSQL:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

## Environment Variables

The server reads the following environment variables (do not hardcode secrets in source files):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI) | Google Gemini API key for chat, roadmaps, notes, lecture search, and Live Voice |
| `SQL_HOST` | Yes | PostgreSQL host address or socket path |
| `SQL_DB_NAME` | Yes | PostgreSQL database name |
| `SQL_USER` | Yes | PostgreSQL application role username |
| `SQL_PASSWORD` | Yes | PostgreSQL application role password |
| `SQL_ADMIN_USER` | Schema push | PostgreSQL admin username used by `drizzle.config.ts` |
| `SQL_ADMIN_PASSWORD` | Schema push | PostgreSQL admin password used by `drizzle.config.ts` |
| `PORT` | No | Server port (defaults to `3000`) |
| `APP_URL` | Recommended | Public base URL of the deployment (e.g., `http://localhost:3000`) |
| `ALLOWED_ORIGINS` | Optional | Comma-separated CORS/origin allowlist for cookie-authenticated API requests |
| `MFA_ENCRYPTION_KEY` | Recommended | 32+ char secret key for AES-256-GCM encryption of TOTP MFA secrets |
| `ADMIN_EMAIL` | Optional | Email address automatically granted the `admin` role |
| `ANTHROPIC_API_KEY` | Optional | Enables Anthropic Claude as an alternate text AI provider |
| `XAI_API_KEY` | Optional | Enables xAI Grok as an alternate text AI provider |
| `AUTH_MAX_LOGIN_ATTEMPTS` | Optional | Failed logins allowed before temporary lockout (default: `5`) |
| `AUTH_LOGIN_WINDOW_MINUTES` | Optional | Rolling window in minutes for login throttling (default: `15`) |
| `AUTH_BASE_LOCKOUT_SECONDS` | Optional | Initial temporary lockout duration in seconds (default: `300`) |
| `AUTH_MAX_LOCKOUT_SECONDS` | Optional | Maximum temporary lockout cap in seconds (default: `900`) |
| `DISABLE_HIBP_CHECK` | Optional | Set to `true` to skip network Have I Been Pwned checks during offline dev |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Optional | Outbound SMTP configuration for verification and password-recovery emails |
| `DISABLE_HMR` | Optional | Set to `true` to disable Vite HMR file watching |

## Development Commands

```bash
# Start full-stack dev server (Express API + Vite middleware on port 3000)
npm run dev

# Type-check the TypeScript codebase
npm run lint

# Run all unit tests (Node native test runner via tsx)
npx tsx --test firestore.rules.test.ts server/*.test.ts src/themes/*.test.ts src/utils/*.test.ts

# Lint Firestore security rules
npx eslint firestore.rules

# Build production frontend bundle (outputs to dist/)
npm run build

# Start production server
npm start
```

## Project Structure

```text
├── server.ts                  # Express server, Auth/Workspace/AI APIs, Vite middleware & WS bridge
├── server/                    # Auth helpers, TOTP MFA, password policy, AI providers, Gemini Live bridge
├── src/
│   ├── App.tsx                # App shell, startup splash & session-aware routing
│   ├── components/            # Dashboard, AuthGate, StartupSplash, Routine, Tasks, Habits, Learning, Voice
│   ├── context/               # SonalContext (workspace state, sync, auth session hooks)
│   ├── db/                    # Drizzle PostgreSQL client, 35-table RLS schema, workspace repository
│   ├── lib/                   # API client, Firebase client/admin helpers
│   ├── themes/                # 10 WCAG-verified light & mixed-color theme definitions
│   └── utils/                 # Adaptive scheduler, habit tracker, life memory, audio, startup state machine
├── public/
│   ├── assets/brand/          # Official Tcmd.A SVG/PNG logos and app icons
│   └── pwa-*.png              # PWA manifest icons
└── .env.example               # Template for required environment variables
```

## Security Notes

- Never commit `.env`, private keys, service account JSON files, or local runtime state directories.
- All user data APIs require an authenticated HttpOnly `sonal_session` cookie and enforce PostgreSQL Row-Level Security (`app.current_user_id`) per user.
- All AI API keys are kept strictly server-side behind `/api/*` and `/ws/live-voice` routes.
