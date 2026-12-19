# TaskFlow (React + Vite)

TaskFlow is a React/Vite frontend with an Express/Mongoose API that stores tasks in MongoDB.

## TaskFlow API URL

The frontend uses `VITE_API_URL` as the backend origin for `/api/tasks` and `/api/activities`. If unset, it defaults to `http://localhost:5000`. To override it locally, create `frontend/.env.local`:

```env
VITE_API_URL=http://localhost:5000
```

Vite embeds this value at build time; rebuild after changing it. `VITE_` values are public in the browser, so never put credentials or other secrets in them.

## Local setup

Use separate terminals from the project root.

### Backend

Install dependencies and run the API:

```sh
cd backend
npm install
npm run dev
```

The backend needs `MONGODB_URI` in `backend/.env` or its runtime environment; keep the URI private. `PORT` defaults to 5000. CORS always allows `http://localhost:5173`; `FRONTEND_URL` may additionally specify an allowed frontend origin. For local development, its value, if set, is `http://localhost:5173`. The current `backend/.env` does not set `FRONTEND_URL`.

### Frontend

In a second terminal:

```sh
cd frontend
npm install
npm run dev
```

Vite serves the frontend at `http://localhost:5173` by default. `VITE_API_URL` can be omitted to use the local backend fallback.

## Task API

Local base URL: `http://localhost:5000`; task collection: `/api/tasks`.

| Method and path | Operation | Request / result |
| --- | --- | --- |
| `GET /api/tasks` | List tasks, newest first | No body; `200` with a JSON array. |
| `POST /api/tasks` | Create a task | JSON with required non-empty `title`; optional `description`, `priority` (`Low`, `Medium`, `High`), `status` (`Pending`, `In Progress`, `Completed`), and `dueDate`. Returns `201` with the task; blank title returns `400`. |
| `PUT /api/tasks/:id` | Update status | JSON `{ "status": "Pending" }` (or another supported status). Returns `200` with the task. |
| `PATCH /api/tasks/:id` | Update status | Same body and supported statuses as PUT. Returns `200` with the task. |
| `DELETE /api/tasks/:id` | Delete a task | No body; returns `200` with a message and deleted task, or `404` if not found. |

## Recent Activity API

| Method and path | Operation | Request / result |
| --- | --- | --- |
| `GET /api/activities` | List recent task activity | No body; returns the latest five records with event type, task ID/title, timestamp, and status transition fields when applicable. |

Task changes and their activity records are written in one MongoDB transaction. Activity records do not include an actor because the application does not currently authenticate users.

## Checks and current verification

The backend `npm test` suite has 14 tests covering task routes, recent activity reads, event recording, and rollback behavior using in-memory models. It does not connect to MongoDB or verify live transaction behavior or CORS.

Previously recorded checks: frontend `npm run lint` passed; `npm run build` succeeded with Vite's advisory that the minified JavaScript chunk exceeds 500 kB; backend `npm test` passed all 5 tests. These results do not verify deployed behavior.

## Security and deployment checklist

- Never commit `.env` files or expose MongoDB credentials. The backend `.gitignore` excludes `backend/.env`; keep any other environment files out of version control too.
- Set production `VITE_API_URL` to the deployed backend origin during the frontend build, and set backend `FRONTEND_URL` to the exact deployed frontend origin. Use the actual deployment origins.
- Production CORS has not been tested. Verify requests from the allowed deployed frontend origin succeed and a different origin is rejected by the browser.
- Provide `MONGODB_URI` securely to the backend and verify database connection and task operations in the deployment environment; automated tests use a fake model.
- The backend package currently has no `start` script. Configure and verify the production launch command (for example, `node server.js` with `backend` as the working directory).

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
