git init# ⚡ QuizMaster — Online Quiz System

A full-stack, backend-intensive online quiz system built with **Node.js + Express**, **MySQL**, and a modern vanilla JS frontend.

---

## 🏗 Architecture

```
quiz-system/
├── backend/
│   ├── config/
│   │   ├── db.js           # MySQL connection pool
│   │   └── schema.sql      # Normalized DB schema + seed data
│   ├── middleware/
│   │   └── auth.js         # JWT authentication & role guard
│   ├── routes/
│   │   ├── auth.js         # Register, login, profile
│   │   ├── quiz.js         # Quiz list, start, answer, submit, history
│   │   └── admin.js        # Admin: CRUD quizzes, questions, users, results
│   ├── server.js           # Express app entry point
│   ├── .env.example        # Environment variable template
│   └── package.json
└── frontend/
    ├── css/style.css       # Design system (dark theme, component styles)
    ├── js/
    │   ├── app.js          # Core SPA logic, quiz taking, results
    │   └── admin.js        # Admin panel logic
    └── index.html          # Single-page application shell
```

---

## 🗃 Database Design (Normalized, 3NF)

```
users          ──< quiz_sessions >── quizzes >── categories
                        |                └──< questions >── options
                   quiz_sessions
                        |
                       answers (per-question upsert)
                        |
                      results (persisted score)
```

### Key tables
| Table | Purpose |
|---|---|
| `users` | Auth with bcrypt-hashed passwords, role (admin/user) |
| `categories` | Normalized topic categories |
| `quizzes` | Quiz metadata — server-side time limit |
| `questions` | MCQ or True/False, point values |
| `options` | Answer choices; `is_correct` hidden from users |
| `quiz_sessions` | **Server controls timer** via `expires_at` timestamp |
| `answers` | Per-question upsert; validated against session |
| `results` | Persisted score, pass/fail, time taken |

---

## ✨ Features

### User Features
- ✅ Register & Login (JWT, bcrypt)
- ✅ Browse published quizzes with attempt tracking
- ✅ **Server-controlled timed quiz sessions** (deadline set by server, not client)
- ✅ Session resume (reconnect to active session)
- ✅ Per-question answer auto-save
- ✅ Max attempts enforcement (server-side)
- ✅ Immediate score + detailed review with explanations
- ✅ Personal quiz history
- ✅ Leaderboard per quiz

### Admin Features
- ✅ Dashboard with live stats (users, quizzes, submissions, active sessions)
- ✅ Full quiz CRUD (create, edit, delete, publish/draft)
- ✅ Question & option management with correct answer control
- ✅ User management (view, enable/disable)
- ✅ All results view
- ✅ Category management

### Technical
- ✅ JWT authentication with expiry
- ✅ Role-based access control (admin vs user)
- ✅ Rate limiting (express-rate-limit)
- ✅ Input validation (express-validator)
- ✅ Security headers (helmet)
- ✅ MySQL transactions for score calculation
- ✅ SQL JOINs, constraints, indexes throughout
- ✅ Robust error handling with proper HTTP status codes

---

## 🚀 Setup & Installation

### Prerequisites
- Node.js v18+
- MySQL 8.0+

### 1. Clone & install dependencies

```bash
cd backend
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your MySQL credentials and JWT secret
```

### 3. Set up the database

```bash
# Log into MySQL
mysql -u root -p

# Run the schema (creates DB, tables, and seed data)
source /path/to/quiz-system/backend/config/schema.sql
```

Or using the command line:
```bash
mysql -u root -p < backend/config/schema.sql
```

### 4. Start the server

```bash
cd backend
node server.js
# or for development:
npm install -g nodemon
nodemon server.js
```

### 5. Open the app

```
http://localhost:3000
```

---

## 🔑 Default Credentials

| Role | Email | Password |
|---|---|---|
| Admin | admin@quizsystem.com | Admin@1234 |

> ⚠️ Change these in production!

---

## 📡 API Reference

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login, receive JWT |
| GET | `/api/auth/me` | Get current user profile |

### Quizzes (user)
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/quiz` | List published quizzes |
| GET | `/api/quiz/:id` | Quiz details + questions (no answers) |
| POST | `/api/quiz/:id/start` | Start session (server sets timer) |
| POST | `/api/quiz/sessions/:sid/answer` | Save answer (upsert) |
| POST | `/api/quiz/sessions/:sid/submit` | Submit & calculate score |
| GET | `/api/quiz/user/history` | User's result history |
| GET | `/api/quiz/:id/leaderboard` | Top 10 for a quiz |

### Admin
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/stats` | Dashboard stats |
| GET/POST | `/api/admin/quizzes` | List / create quiz |
| PUT/DELETE | `/api/admin/quizzes/:id` | Update / delete quiz |
| GET | `/api/admin/quizzes/:id/full` | Quiz with answers (admin only) |
| POST | `/api/admin/quizzes/:id/questions` | Add question |
| DELETE | `/api/admin/questions/:id` | Delete question |
| GET | `/api/admin/users` | List all users |
| PATCH | `/api/admin/users/:id/toggle` | Enable/disable user |
| GET | `/api/admin/results` | All results |

---

## 🔒 Security Design

1. **Passwords** — bcrypt with cost factor 12
2. **JWT** — 8-hour expiry, signed with secret key
3. **Server-side timer** — `expires_at` is set by server; client clock is irrelevant
4. **Answer validation** — Every answer checked: session belongs to user, question in quiz, option in question
5. **Score calculation** — Happens server-side in a MySQL transaction; client sends no scores
6. **Rate limiting** — Auth: 20 req/15min; General: 200 req/15min
7. **Input validation** — All inputs validated with express-validator
8. **Helmet** — Secure HTTP headers

---

## 🎨 Frontend Design

- Dark theme with blue/purple gradient accent system
- **Syne** (display font, geometric and bold) + **DM Sans** (body)
- Smooth page transitions, timer urgency animation
- Question dot navigation for non-linear quiz navigation
- Responsive card grid, mobile-friendly

---

## 📈 SQL Highlights

The project uses advanced SQL throughout:

- **JOINs** — quizzes↔categories↔users, results↔users↔quizzes
- **Subqueries** — attempt count, last score per user per quiz
- **Transactions** — Score calculation with `FOR UPDATE` row locking
- **ON DUPLICATE KEY UPDATE** — Answer upsert
- **Aggregate functions** — `AVG`, `COUNT`, `MAX`, `MIN` for leaderboards & stats
- **CHECK constraints** — `pass_percent BETWEEN 1 AND 100`
- **Indexes** — Covering indexes on foreign keys and frequently-filtered columns
- **Cascades** — `ON DELETE CASCADE` for questions→options, sessions→answers
"# quiz-system" 
"# quiz-system" 
