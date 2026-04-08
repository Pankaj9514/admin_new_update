# GrowQR Admin Hub
A comprehensive administrative dashboard for managing GrowQR business operations, candidates, and AI-driven workflows.

## Features
- **Candidate Management**: Manage resumes, onboarding, and status tracking.
- **Business Dashboard**: Real-time stats and growth metrics.
- **Native Authentication**: Secure email/password login and magic links.
- **AI Integration**: Custom resume parsing and candidate profiling.

## Getting Started

### Prerequisites
- Node.js (v18+)
- Python 3.10+
- PostgreSQL

### Installation

#### Backend Setup
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
# Configure your .env file
# Apply DB migrations (recommended)
alembic upgrade head
python3 main.py
```

#### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

### Migrations
Database schema changes are managed with Alembic.

```bash
cd backend
source venv/bin/activate
alembic upgrade head
```

To generate a new migration:
```bash
cd backend
source venv/bin/activate
alembic revision --autogenerate -m "describe_change"
```

### Tests
```bash
cd backend
source venv/bin/activate
pytest
```

### One-Command Tester Admin Seed (Localhost)
Use this to give all local testers the same admin-level view and access:

```bash
cd backend
export DATABASE_URL='postgresql://postgres:postgres@localhost:5432/postgrace'
./scripts/seed_test_admin.sh
```

Default tester login after seed:
- Email: `madhavkumar691996@gmail.com`
- Password: `Admin@12345`

### One-Command Shared Test Users Seed (Localhost)
Use this to create the same login users on another system for QA/testing:

```bash
cd backend
export DATABASE_URL='postgresql://postgres:postgres@localhost:5432/postgrace'
./scripts/seed_test_users.sh
```

Seeded users (all password: `Admin@12345`):
- `madhavkumar691996@gmail.com` (admin)
- `yogeshjangir7413@gmail.com` (student)
- `saurabhbalwada2002@gmail.com` (student)
- `priyaradh79@gmail.com` (student)
- `pankajsingh30122001@gmail.com` (student)
- `bibin@growqr.ai` (student)

### Running with Docker
If you have Docker installed, you can start the entire stack with a single command:
```bash
cp .env.example .env
docker-compose up --build
```
This will start the Frontend (3000), Backend (8000), and Redis (6379) automatically.

The backend container applies Alembic migrations on startup with:
```bash
alembic upgrade head
```
If you run the backend outside Docker, you must run that migration command manually before testing signup, login, or resume uploads.

If you access the app from another host, LAN IP, or custom domain, update these values in `.env` before building:

```bash
FRONTEND_URL=http://YOUR_HOST_OR_IP:3000
BACKEND_PUBLIC_URL=http://YOUR_HOST_OR_IP:8000
CORS_ORIGINS=http://YOUR_HOST_OR_IP:3000
NEXT_PUBLIC_API_URL=http://YOUR_HOST_OR_IP:8000/api
```

After changing those values, rebuild the containers:
```bash
docker compose up --build
```

### Production Safety Notes
Before deploying, ensure these environment values are explicitly set:

1. `DATABASE_URL`
2. `SECRET_KEY` (minimum 32 chars)
3. `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
4. `AUTO_SCHEMA_BOOTSTRAP=false` (migrations only)
5. `ENABLE_ADMIN_RESET_ENDPOINT=false`
6. `EXPOSE_MAGIC_LINK_TOKEN=false` (do not expose raw magic token/link in API responses)

The magic-link API intentionally hides raw login tokens in production mode (`ENVIRONMENT=production`).

## Deployment
This project is structured for easy deployment to platforms like Vercel (Frontend) and Render/Heroku/Railway (Backend).

### Production Build
```bash
cd frontend
npm run build
```
