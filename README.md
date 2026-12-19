# TaskFlow — Team Task Management

TaskFlow is a full-stack MERN task management application designed to help teams organize projects, assign responsibilities, track progress, and monitor productivity through an interactive dashboard.

## Screenshots

### Dashboard
![TaskFlow Dashboard](docs/screenshots/dashboard.png)

### Task Management
![TaskFlow Tasks](docs/screenshots/tasks.png)

### Team Workspace
![TaskFlow Team](docs/screenshots/team.png)

## Features

- **Dashboard analytics:** View total, pending, in-progress, completed, and overdue tasks.
- **Task management:** Create, edit, update, assign, filter, search, and delete tasks.
- **Project tracking:** Monitor project progress based on associated tasks.
- **Team management:** Add, edit, and remove team members and track their task assignments.
- **Calendar:** View scheduled tasks by due date and navigate between months.
- **Activity tracking:** Record task creation, status changes, and deletion.
- **Notifications:** View notifications and track unread counts.
- **Authentication:** Register, sign in, maintain sessions, and sign out securely.
- **Data isolation:** Keep tasks, activities, and team members scoped to their respective accounts.
- **Interactive demo:** Explore a preconfigured workspace without creating an account.
- **Validation and error handling:** Handle invalid input, duplicate emails, missing resources, and failed API requests.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS, DaisyUI |
| Charts and icons | Recharts, Lucide React |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | Server-side sessions, Argon2id password hashing |
| Testing | Node.js test runner and frontend lint/build checks |

## Getting Started

### Prerequisites

- Node.js and npm
- A MongoDB deployment that supports transactions, such as a replica set or sharded cluster
- Git

### 1. Clone the repository

```bash
git clone https://github.com/bhanu-teja-s/TaskFlow.git
cd TaskFlow
```

### 2. Configure the backend

Create a local environment file by copying the example.

**PowerShell:**

```powershell
Copy-Item backend/.env.example backend/.env
```

Open `backend/.env` and configure the required variables:

```dotenv
MONGODB_URI=your_mongodb_connection_string
PORT=5000
SESSION_SECRET=your_long_random_secret
FRONTEND_URL=http://localhost:5173
```

Use a strong, randomly generated session secret. Configure any additional demo-account variables documented in `backend/README.md` if you want to create or reset the demo account.

Never commit `.env` files or expose database credentials and session secrets.

Install dependencies and start the backend:

```powershell
cd backend
npm install
npm run dev
```

The API runs at `http://localhost:5000` by default.

### 3. Configure the frontend

Open a second terminal at the repository root.

Optionally create a frontend environment file:

```powershell
Copy-Item frontend/.env.example frontend/.env
```

Set `VITE_API_URL` if your backend is hosted somewhere other than the default local address. Use the backend origin without an `/api` suffix.

Install dependencies and start Vite:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Demo Access

**Live demo:** [https://task-flow-pi-inky.vercel.app/](https://task-flow-pi-inky.vercel.app/)

The application includes an interactive demo workspace for exploring task and team management. The demo uses a shared account, so changes made by demo visitors may persist and be visible to other visitors.

For demo-account setup instructions, see [`backend/README.md`](backend/README.md).

## API Overview

The local API base URL is `http://localhost:5000`.

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register an account |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/session` | Check the current session |
| POST | `/api/auth/demo` | Enter the configured demo workspace |

### Tasks, activities, and team

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/tasks` | List accessible tasks |
| POST | `/api/tasks` | Create a task |
| PATCH | `/api/tasks/:id` | Update a task |
| PUT | `/api/tasks/:id` | Update a task |
| DELETE | `/api/tasks/:id` | Delete a task |
| GET | `/api/activities` | List recent activity |
| GET | `/api/team-members` | List team members |
| POST | `/api/team-members` | Add a team member |
| PATCH | `/api/team-members/:id` | Update a team member |
| DELETE | `/api/team-members/:id` | Delete a team member |

Protected endpoints require a valid authenticated session. The server enforces account-level data access and validates incoming data.

Refer to the backend route files for exact request fields and response formats.

## Testing and Validation

Run backend tests:

```powershell
cd backend
npm test
```

Run frontend linting and a production build:

```powershell
cd frontend
npm run lint
npm run build
```

The production frontend build is generated in `frontend/dist`.

## AI-Assisted Development — Code0

The Code0 VS Code extension assisted with focused code reviews, workflow analysis, and test-design suggestions. These activities did not automatically apply code changes. Suggestions below are distinguished from confirmed outcomes; no unreported test execution or runtime verification is implied.

### Express Middleware Review

- **Assistance:** Code0 reviewed pasted Express CORS, JSON parsing, and session middleware configuration.
- **Reviewed:** The middleware configuration provided for review.
- **Outcome:** Code0 raised a potential concern about requests to non-routed paths. No code changes were made, and the concern was not confirmed as a vulnerability.

### Task API Validation Review

- **Assistance:** Code0 reviewed the task-creation handler.
- **Reviewed:** The relevant handler and validation helper are in `backend/routes/taskRoutes.js` and can be compared.
- **Outcome:** Code0 highlighted a possible missing `dueDate` validation case. Invalid-date runtime behavior was not confirmed during this activity.

### Date-Validation Test Design

- **Assistance:** Code0 suggested an edge-case test for `parseDueDate()`.
- **Reviewed:** The suggestion concerned an invalid calendar date such as `2023-01-00`.
- **Outcome:** The proposed test was not executed during this activity.

### Task-Creation Workflow Analysis

- **Assistance:** Code0 traced the task-creation workflow.
- **Reviewed:** Validation, database writes, activity logging, and error handling in `backend/routes/taskRoutes.js`.
- **Outcome:** Code0 suggested reviewing validation consistency. No code changes were made.

### Backend Test Coverage Review

- **Assistance:** Code0 reviewed and summarized task-related test coverage.
- **Reviewed:** `backend/test/taskRoutes.test.js`.
- **Outcome:** Code0 suggested further investigation of omitted and non-string `dueDate` values. Those suggested cases were not executed during the review.

## Security Notes

- Passwords are hashed using Argon2id.
- Authentication uses server-side sessions and HTTP-only cookies.
- Protected resources are scoped to the authenticated account.
- Cross-origin write requests are checked by the backend.
- Database connection strings and session secrets belong in environment variables.
- MongoDB transactions require a compatible deployment.

## Project Structure

```text
TaskFlow/
├── backend/
│   ├── config/
│   ├── lib/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   └── test/
├── frontend/
│   └── src/
├── docs/
│   └── screenshots/
└── README.md
```

## Future Improvements

- Expand automated end-to-end testing for critical user workflows.
- Improve productivity reporting and analytics.
- Strengthen production monitoring and operational observability.

## License

No license has been specified yet.
