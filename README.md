# TaskFlow

TaskFlow is a MERN task-management application for organizing work across projects. Its dashboard summarizes task progress and activity, while the Express API persists tasks and activity records in MongoDB.

## Features

- Dashboard analytics for total, pending, in-progress, completed, and overdue tasks
- Create, update status, and delete tasks
- Search task titles and descriptions
- Filter tasks by status and priority
- Project progress calculated from tasks in each project
- Weekly productivity chart based on task creation dates
- Recent activity persisted for task creation, status changes, and deletion

## Technology stack

- Frontend: React, Vite, Tailwind CSS, Recharts, and Lucide React
- Backend: Node.js, Express, and Mongoose
- Database: MongoDB

## Prerequisites

- Node.js and npm. Development was tested with Node.js 24.14.0 and npm 11.9.0; these are tested versions, not minimum requirements.
- A MongoDB deployment reachable by the backend
- MongoDB transaction support: use a replica set or sharded cluster. A standalone MongoDB server does not support the transactions used to keep task changes and activity records consistent.

## Local setup

### Backend

From the repository root, copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` to your local MongoDB replica-set URI. The example uses a replica set named `rs0`; configure your local MongoDB accordingly. Keep `.env` files private and out of version control.

```sh
cd backend
npm install
npm run dev
```

The backend loads `backend/.env` relative to `backend/server.js`. `npm run dev` uses Nodemon; `npm start` runs `node server.js`.

### Frontend

In a second terminal, from the repository root, optionally copy `frontend/.env.example` to `frontend/.env`. The frontend defaults to the local backend URL if `VITE_API_URL` is unset.

```sh
cd frontend
npm install
npm run dev
```

Vite serves the frontend at `http://localhost:5173` by default. `VITE_` variables are included in the browser bundle, so do not put credentials or other secrets in them.

## Environment variables

| Variable | Application | Required | Default / example |
| --- | --- | --- | --- |
| `MONGODB_URI` | Backend | Yes | No default. The backend template contains a local replica-set example. |
| `PORT` | Backend | No | `5000` |
| `FRONTEND_URL` | Backend | No | No environment-variable default. `http://localhost:5173` is always allowed; setting this adds another allowed HTTP(S) origin. |
| `VITE_API_URL` | Frontend | No | `http://localhost:5000`; use the backend origin without an `/api` suffix. |

The backend requires `MONGODB_URI` before it starts. Task changes and their corresponding activity records use MongoDB transactions, so the configured deployment must support transactions.

## API

The local API base URL is `http://localhost:5000`.

| Method and path | Description | Request body |
| --- | --- | --- |
| `GET /api/tasks` | List tasks, newest first | None |
| `POST /api/tasks` | Create a task | JSON object with `title` (required, 3–100 trimmed characters); optional `description` (up to 500 characters), `project`, `priority` (`Low`, `Medium`, `High`), `status` (`Pending`, `In Progress`, `Completed`), and `dueDate` |
| `PATCH /api/tasks/:id` | Update task status | JSON object such as `{ "status": "In Progress" }` |
| `PUT /api/tasks/:id` | Update task status | Same body as PATCH |
| `DELETE /api/tasks/:id` | Delete a task | None |
| `GET /api/activities` | List the five most recent task activity records | None |

Task creation defaults `project` to `TaskFlow App`, `priority` to `Medium`, and `status` to `Pending` when omitted. The activities endpoint returns task-created, task-status-changed, and task-deleted events with their timestamps and task titles.

## Checks

Run each command from its package directory:

```sh
# Backend tests
cd backend
npm test

# Frontend lint and production build
cd ../frontend
npm run lint
npm run build
```

The frontend production build is written to `frontend/dist`.

## Screenshots and demo

- Dashboard screenshots: **Placeholder — add screenshots before publishing.**
- Live demo: **Placeholder — add a demo URL if one becomes available.**
