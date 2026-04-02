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

### Running with Docker
If you have Docker installed, you can start the entire stack with a single command:
```bash
docker-compose up --build
```
This will start the Frontend (3000), Backend (8000), and Redis (6379) automatically.

## Deployment
This project is structured for easy deployment to platforms like Vercel (Frontend) and Render/Heroku/Railway (Backend).

### Production Build
```bash
cd frontend
npm run build
```
