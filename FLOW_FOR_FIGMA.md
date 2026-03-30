# GrowQR Admin Hub - Technical Architecture and End-to-End Flow

## 1. Document Purpose

This is a **technical architecture document** for understanding:

1. How the system is structured (folder + component responsibilities)
2. How runtime works (startup, auth, data, dependencies)
3. How each end-to-end flow works (request -> backend -> DB -> response)
4. What is currently implemented vs UI-only/planned

Use this as the source to draw Figma flow diagrams.

---

## 2. Technology Stack

## Frontend

- Next.js (App Router)
- React + TypeScript
- TanStack Query (provider configured)
- UI components under `src/components/ui`
- Local auth state via `localStorage` + `AuthContext`

## Backend

- FastAPI
- SQLAlchemy ORM
- Pydantic schemas
- JWT auth (`PyJWT`, `passlib`)
- Redis cache (`fastapi-cache`)

## Infrastructure

- Docker Compose
- PostgreSQL
- Redis
- Adminer (DB admin UI)

---

## 3. Repository Structure (Technical)

```text
admin-tool/
├─ frontend/
│  ├─ src/app/                         # Next.js route segments
│  │  ├─ login/                        # login/signup/forgot/magic-link request UI
│  │  ├─ magic-login/                  # token verify -> session create
│  │  ├─ reset-password/               # reset UI (backend endpoints currently missing)
│  │  ├─ verify-email/                 # verify UI (backend endpoints currently missing)
│  │  └─ (dashboard)/                  # authenticated area
│  │     ├─ page.tsx                   # dashboard stats
│  │     ├─ users/                     # user CRUD
│  │     ├─ candidates/                # candidate table + bulk actions
│  │     ├─ candidates/[candidateId]/  # candidate profile view/actions
│  │     ├─ categories/                # category management
│  │     ├─ use-cases/                 # use case management
│  │     ├─ business-dashboard/        # business dashboard widgets
│  │     ├─ settings/ logs/ courses/ assessments/ # mostly UI/static
│  ├─ src/lib/api.ts                   # API base, auth header, token expiry/cleanup
│  ├─ src/lib/database.ts              # business API wrapper functions
│  ├─ src/contexts/AuthContext.tsx     # auth session state
│  └─ src/components/admin/            # reusable admin features (modals/upload)
│
├─ backend/
│  ├─ main.py                          # uvicorn entrypoint bridge
│  └─ app/
│     ├─ main.py                       # FastAPI app init + router mount + startup
│     ├─ database.py                   # engine/session setup
│     ├─ models/models.py              # ORM tables
│     ├─ schemas/schemas.py            # request/response schemas
│     ├─ core/
│     │  ├─ config.py                  # env config
│     │  ├─ security.py                # JWT + get_current_user dependency
│     │  ├─ resume_parser.py           # PDF parsing/extraction logic
│     │  ├─ mail.py                    # Resend/SMTP sender
│     │  └─ clerk.py                   # Clerk invitation integration
│     └─ api/
│        ├─ auth.py                    # auth + magic link endpoints
│        ├─ users.py                   # users + candidates operations
│        ├─ dashboard.py               # metrics endpoints
│        ├─ data.py                    # categories/use-cases endpoints
│        ├─ jobs.py                    # resume bulk upload pipeline
│        └─ profiles.py                # user profile endpoints
│
└─ docker-compose.yml                  # service orchestration
```

---

## 4. Runtime Architecture

## Service Ports

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- Postgres host access: `localhost:6433`
- Redis: `localhost:6379`
- Adminer: `http://localhost:8080`

## Startup Sequence

1. `docker compose up --build`
2. `db` and `redis` become healthy
3. `backend` starts:
   - validates DB connectivity with retry loop
   - runs `models.Base.metadata.create_all(...)`
   - initializes Redis cache backend
4. `frontend` starts (`next start`)
5. browser traffic starts at frontend

---

## 5. Request Path (Frontend to DB)

Standard request chain:

1. User action on page (`src/app/...`)
2. Page calls method from `src/lib/database.ts`
3. `database.ts` uses `apiFetch` in `src/lib/api.ts`
4. `apiFetch` attaches JWT from `localStorage` (if present)
5. Request sent to FastAPI endpoint (`backend/app/api/*.py`)
6. Auth-protected routes run `get_current_user`
7. SQLAlchemy queries execute via `SessionLocal`
8. Response returned to frontend and rendered

---

## 6. Authentication and Session Model

## Token Lifecycle

1. Login/signup/magic-verify returns JWT
2. Frontend stores:
   - `localStorage.token`
   - `localStorage.user`
3. Every API call includes `Authorization: Bearer <token>`
4. Client checks token expiry (`exp`) before request
5. If expired/401:
   - clear session (`clearAuthSession`)
   - dispatch logout event
   - redirect to login in protected flows

## Backend Enforcement

- Most routers use `Depends(get_current_user)`
- `get_current_user` decodes JWT and fetches user by `sub=email`

---

## 7. Data Model (Primary Tables)

## `users`

- identity + contact fields
- role/status (`user_type`, `status`)
- candidate metadata (`onboarding`, `resume`, `metadata_fields`)
- auth field (`password_hash`)

## `magic_tokens`

- one-time login tokens
- token string + email + expiry

## `categories`

- role-play category list

## `use_cases`

- use-case records linked by `category_id`

## `user_profiles`

- structured profile details (skills, education, experience, links)

## `resume_upload_logs`

- audit trail of each uploaded resume
- status: `success | duplicate | failed`

---

## 8. Backend API Inventory (Implemented)

## Auth (`/api/auth`)

- `POST /login`
- `POST /signup`
- `POST /generate-magic-link`
- `GET /verify-magic-link`

## Users/Candidates (`/api`) (JWT required)

- `GET /users`
- `GET /users/{user_id}`
- `POST /users`
- `PUT /users/{user_id}`
- `DELETE /users/{user_id}`
- `POST /users/{user_id}/photo`
- `POST /users/batch-update`
- `POST /users/batch-delete`
- `GET /candidates/{candidate_id}`
- `POST /candidates/{candidate_id}/regenerate-qr`
- `POST /candidates/{candidate_id}/reset-login`

## Dashboard (JWT required)

- `GET /api/dashboard/stats`
- `POST /api/admin/reset`

## Data (JWT required)

- `GET /api/categories`
- `POST /api/categories`
- `GET /api/use-cases`
- `POST /api/use-cases`

## Resumes (JWT required)

- `POST /api/resumes/bulk-upload`

## Profiles (JWT required)

- `GET /api/profiles/{user_id}`
- `POST /api/profiles`
- `DELETE /api/profiles/{user_id}`

---

## 9. End-to-End Technical Flows

## 9.1 Login (Email + Password)

1. UI form submit on `/login`
2. `userLogin(email,password)` -> `POST /api/auth/login`
3. Backend validates password hash
4. JWT issued with expiry
5. Frontend stores token/user
6. Protected dashboard layout allows access

## 9.2 Signup

1. Signup mode on login page
2. `POST /api/auth/signup`
3. Backend creates user + hashes password
4. JWT returned
5. Frontend auto-signs in

## 9.3 Magic Link

1. User requests magic link by email
2. `POST /api/auth/generate-magic-link`
3. Backend:
   - ensures user exists
   - creates `magic_tokens` row with TTL
   - sends invite/email through Clerk or SMTP/Resend
4. User opens `/magic-login?token=...`
5. Frontend calls `GET /api/auth/verify-magic-link`
6. Backend validates token + expiry, issues JWT, deletes token
7. Frontend starts authenticated session

## 9.4 Dashboard Metrics

1. Dashboard page mounts
2. `fetchDashboardStats()` -> `GET /api/dashboard/stats`
3. Backend aggregates counts/time-series via SQL queries
4. Frontend renders charts/cards

## 9.5 Users CRUD

1. Users page fetches paginated data (`GET /api/users`)
2. Create: `POST /api/users`
3. Update: `PUT /api/users/{id}`
4. Delete: `DELETE /api/users/{id}`
5. Backend clears cache after write operations

## 9.6 Candidate Management

1. Candidates page fetches from users endpoint and maps to candidate shape
2. Single actions:
   - status update (`PUT /api/users/{id}`)
   - delete (`DELETE /api/users/{id}`)
   - regenerate QR token (`POST /api/candidates/{id}/regenerate-qr`)
   - reset login token (`POST /api/candidates/{id}/reset-login`)
3. Bulk actions:
   - status update (`POST /api/users/batch-update`)
   - delete (`POST /api/users/batch-delete`)

## 9.7 Bulk Resume Upload Pipeline

1. Multiple PDFs selected in UI
2. Frontend sends multipart request to `/api/resumes/bulk-upload`
3. Backend loops file-by-file:
   - validate extension/content bytes
   - parse text from PDF (`pdfplumber`)
   - extract email/name/phone/address
   - branch A: existing email -> duplicate flow + new magic token + email send
   - branch B: new email -> create candidate + resume metadata + token + email send
   - write upload log row
4. Single DB commit for batch
5. Summary response returned (created/duplicate/failed counts)
6. UI shows result table and link/QR export tools

## 9.8 Candidate Detail

1. Load candidate by ID (`GET /api/candidates/{id}`)
2. Optional actions:
   - upload profile photo
   - toggle status
   - regenerate/reset login token
   - delete candidate

---

## 10. Redis/Cache Behavior

- Cache backend initialized during app startup
- Write operations in multiple routers call `FastAPICache.clear(...)`
- Used mainly for cache invalidation signaling after mutations

---

## 11. External Integration Behavior

## Email

- Primary: Resend (if API key configured)
- Fallback: SMTP
- If neither configured: logs action without actual send

## Clerk

- If `CLERK_SECRET_KEY` present:
  - sends invitation through Clerk API
- If Clerk request fails:
  - optional fallback email send

---

## 12. Known Gaps / Mismatch Areas

These are important for architecture accuracy:

1. Frontend references some auth endpoints not present in backend routes (forgot/reset password, verify-email, resend-verification, generate-token by user id).
2. Frontend categories/use-cases screens call update/delete methods, but backend currently exposes only list/create for these resources.
3. `settings`, `logs`, `courses`, `assessments` are mostly UI/static and not deeply API-backed yet.

Mark these nodes as **Planned / Not Implemented** in your Figma flow.

---

## 13. Figma Diagram Blueprint (Technical)

Create these diagrams:

1. **System Context Diagram**
   - Browser -> Next.js -> FastAPI -> Postgres/Redis -> Clerk/Email
2. **Auth Sequence Diagram**
   - login/signup/magic-link branches
3. **CRUD + Dashboard Sequence**
   - users/candidates/dashboard stats
4. **Resume Upload Pipeline Diagram**
   - validate -> parse -> upsert user -> token -> notify -> log -> summary
5. **Data Model Diagram (ER style)**
   - users, magic_tokens, user_profiles, categories, use_cases, resume_upload_logs

Use swimlanes:

1. User
2. Frontend
3. Backend API
4. Database/Cache
5. External services

---

## 14. Quick Summary

This project is a containerized Next.js + FastAPI admin platform with JWT auth, candidate lifecycle management, dashboard analytics, and a bulk resume ingestion pipeline that creates/updates candidates and provisions magic-link access.
