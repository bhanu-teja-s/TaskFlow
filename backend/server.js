const dns = require("node:dns");

dns.setServers(["8.8.8.8", "1.1.1.1"]);

require("dotenv").config({
  path: require("node:path").join(__dirname, ".env"),
});

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const sanitizeStartupError = connectDB.sanitizeMongoError;
const User = require("./models/User");
const Task = require("./models/Task");
const Activity = require("./models/Activity");
const TeamMember = require("./models/TeamMember");
const taskRoutes = require("./routes/taskRoutes");
const activityRoutes = require("./routes/activityRoutes");
const teamMemberRoutes = require("./routes/teamMemberRoutes");
const authRoutes = require("./routes/authRoutes");
const { createSessionMiddleware } = require("./middleware/session");
const requireAuth = require("./middleware/requireAuth");
const requireTrustedOrigin = require("./middleware/requireTrustedOrigin");
const {
  assertOwnershipReady,
  ensureTeamMemberOwnerIndex,
} = require("./lib/dataOwnership");

const PORT = process.env.PORT || 5000;

function getAllowedOrigins(production = process.env.NODE_ENV === "production") {
  const allowedOrigins = production ? [] : ["http://localhost:5173"];
  if (process.env.FRONTEND_URL) {
    const frontendUrl = new URL(process.env.FRONTEND_URL);
    if (
      !["http:", "https:"].includes(frontendUrl.protocol) ||
      frontendUrl.username ||
      frontendUrl.password ||
      (production && frontendUrl.protocol !== "https:")
    ) {
      throw new Error(
        "FRONTEND_URL must be a valid HTTPS URL without credentials in production"
      );
    }
    allowedOrigins.push(frontendUrl.origin);
  } else if (production) {
    throw new Error("FRONTEND_URL must be configured in production");
  }
  return [...new Set(allowedOrigins)];
}

function createApp({
  UserModel = User,
  TaskModel = Task,
  ActivityModel = Activity,
  TeamMemberModel = TeamMember,
  sessionStore,
  sessionSecret = process.env.SESSION_SECRET,
  mongoUrl = process.env.MONGODB_URI,
  production = process.env.NODE_ENV === "production",
  allowedOrigins = getAllowedOrigins(production),
  rateLimitMax = 10,
  ownershipReady = false,
  demoUserId = process.env.DEMO_USER_ID,
} = {}) {
  const app = express();
  if (production) {
    app.set("trust proxy", 1);
  }
  const requireOwnedData = (req, res, next) => {
    if (!ownershipReady) {
      return res.status(503).json({
        message:
          "Task data is temporarily unavailable until ownership migration is complete",
      });
    }
    return next();
  };

  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(express.json());
  app.use(
    createSessionMiddleware({
      secret: sessionSecret,
      mongoUrl,
      store: sessionStore,
      production,
    })
  );
  app.use(
    "/api/auth",
    authRoutes.createAuthRouter(UserModel, {
      allowedOrigins,
      rateLimitMax,
      production,
      demoUserId,
    })
  );
  app.use(
    "/api/tasks",
    requireAuth(UserModel),
    requireTrustedOrigin(allowedOrigins),
    requireOwnedData,
    taskRoutes.createTaskRouter(TaskModel, ActivityModel, TeamMemberModel)
  );
  app.use(
    "/api/activities",
    requireAuth(UserModel),
    requireTrustedOrigin(allowedOrigins),
    requireOwnedData,
    activityRoutes.createActivityRouter(ActivityModel)
  );
  app.use(
    "/api/team-members",
    requireAuth(UserModel),
    requireTrustedOrigin(allowedOrigins),
    requireOwnedData,
    teamMemberRoutes.createTeamMemberRouter(TeamMemberModel, TaskModel)
  );

  app.get("/", (req, res) => {
    res.json({
      message: "TaskFlow API is running!",
    });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    if (error.type === "entity.parse.failed") {
      return res.status(400).json({
        message: "Invalid request body",
      });
    }

    if (error.type === "entity.too.large") {
      return res.status(413).json({
        message: "Request body too large",
      });
    }

    const errorType = error instanceof Error ? error.name : "UnknownError";
    console.error(`Unhandled API request failed (${errorType})`);
    return res.status(500).json({
      message: "Internal server error",
    });
  });

  return app;
}

// Connect to MongoDB before starting the server
async function startServer() {
  try {
    await connectDB();
    const models = {
      UserModel: User,
      TaskModel: Task,
      ActivityModel: Activity,
      TeamMemberModel: TeamMember,
    };
    let ownershipReady = true;
    try {
      await assertOwnershipReady(models);
      await ensureTeamMemberOwnerIndex(TeamMember);
    } catch (error) {
      if (
        error.code !== "OWNERSHIP_MIGRATION_REQUIRED" &&
        error.code !== "OWNERSHIP_DATA_INCONSISTENT"
      ) {
        throw error;
      }
      ownershipReady = false;
      console.error(
        "Task, activity, and team-member APIs disabled until ownership is repaired."
      );
    }

    const app = createApp({ ownershipReady });
    app.listen(PORT, () => {
      console.log(`TaskFlow API running on http://localhost:${PORT}`);
    });
  } catch (error) {
    const details = sanitizeStartupError(error, process.env.MONGODB_URI);
    console.error(
      `Failed to start server (name=${details.name}, code=${details.code}): ${details.message}`
    );
    if (details.stack) {
      console.error(details.stack);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, getAllowedOrigins, startServer };
