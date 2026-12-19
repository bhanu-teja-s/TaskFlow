# TaskFlow backend

## Legacy ownership migration

Tasks, activities, and team members created before authentication have no owner. While any such records remain, the server keeps authentication available but returns `503` from the protected data APIs. Public registration never claims legacy records automatically.

Before migrating:

1. Back up the MongoDB database.
2. Select the account that should own **all currently unowned records** using an out-of-band decision. Do not select an account merely because it was the first public registration. If records belong to different people or workspaces, do not use this one-owner migration; prepare a reviewed per-record ownership mapping first.
3. Ensure that account exists, then verify its user ObjectId from the trusted registration/login result. New accounts can be registered while data APIs are disabled.
4. Stop the API before migrating.

From the `backend` directory, run:

```powershell
$verifiedUserId = "replace-with-the-verified-24-hex-user-id"
npm run migrate:ownership -- --owner-user-id $verifiedUserId
```

The migration validates the explicit user ID, updates only records with a missing or null `owner` inside a MongoDB transaction, preserves records already assigned to valid users, and creates the owner-scoped team-member email index before removing the legacy global email index. It can be safely rerun. It fails if the selected account does not exist, if existing records reference unknown users, or if the database cannot complete the migration.

Afterward, start the API normally. Startup checks that every task, activity, and team member has a valid owner. It will fail closed if ownership is incomplete or inconsistent.

## Interactive demo workspace

Demo login is disabled unless `DEMO_USER_ID` is set to the ObjectId of a dedicated `User` record whose `isDemo` field is explicitly `true`. Public registration cannot set this flag, and `/api/auth/demo` accepts no account identifier or credentials; it only creates a normal server-side session for that configured, verified record. Missing, invalid, or unmarked accounts leave demo login unavailable.

To create and configure a dedicated account locally:

1. Back up the database and ensure the backend `.env` has a valid `MONGODB_URI`.
2. Set `DEMO_USER_NAME`, `DEMO_USER_EMAIL`, and `DEMO_USER_PASSWORD` in the ignored local `backend/.env` file. Use a dedicated email/password and a password between 12 and 128 characters. Never put real values in `.env.example` or commit `.env`.
3. From the `backend` directory, run:

   ```powershell
   npm run setup:demo-user
   ```

The script creates a missing account with an Argon2id hash, marks it `isDemo: true`, and writes its verified ObjectId to `DEMO_USER_ID` in local `.env`. It is safe to rerun: an existing demo account must match the configured name and password. It never replaces an existing password. If the email belongs to an unmarked account, setup requires `DEMO_USER_ID` to already match that account and refuses promotion if it owns any tasks, activities, or team members. A password/name/ID mismatch fails without updating that account.

After setup, restart the backend. Populate the demo account only with data safe for public users to view and change. Demo visitors share this workspace. Task and team-member creation, editing, status updates, and deletion are enabled, but all reads and writes remain scoped to the authenticated demo user's records; regular users' records are not accessible. The normal ownership-readiness check still applies. This script does not migrate, claim, or delete existing records.

Demo API requests continue to require a valid server-side session and trusted Origin for writes. Activities are available for reading and are created as part of task operations. Demo logout uses the normal `/api/auth/logout` endpoint.
