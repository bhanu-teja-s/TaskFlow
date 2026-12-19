const argon2 = require("argon2");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const User = require("../models/User");
const { SESSION_COOKIE_NAME } = require("../middleware/session");
const requireTrustedOrigin = require("../middleware/requireTrustedOrigin");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedFields = {
  register: new Set(["name", "email", "password"]),
  login: new Set(["email", "password"]),
};

function validateBody(body, fields) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid request body" };
  }

  const keys = Object.keys(body);
  if (keys.length !== fields.size || keys.some((key) => !fields.has(key))) {
    return { error: "Invalid request body" };
  }

  if (typeof body.email !== "string") {
    return { error: "Invalid email address" };
  }
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email)) {
    return { error: "Invalid email address" };
  }

  if (
    typeof body.password !== "string" ||
    body.password.length < 12 ||
    body.password.length > 128
  ) {
    return { error: "Password must be between 12 and 128 characters" };
  }

  if (fields.has("name")) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return { error: "Name is required" };
    }
    if (body.name.trim().length > 100) {
      return { error: "Name cannot exceed 100 characters" };
    }
  }

  return {
    value: {
      ...(fields.has("name") ? { name: body.name.trim() } : {}),
      email,
      password: body.password,
    },
  };
}

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    ...(user.isDemo === true ? { isDemo: true } : {}),
  };
}

function regenerateSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }

      req.session.userId = String(userId);
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session) {
      resolve();
      return;
    }
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

function createAuthRouter(
  UserModel = User,
  {
    allowedOrigins = ["http://localhost:5173"],
    rateLimitMax = 10,
    production = process.env.NODE_ENV === "production",
    demoUserId = process.env.DEMO_USER_ID,
  } = {}
) {
  const router = express.Router();
  const trustedOrigin = requireTrustedOrigin(allowedOrigins);
  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many authentication attempts. Try again later." },
  });

  router.post("/register", trustedOrigin, authRateLimit, async (req, res) => {
    const { value, error } = validateBody(req.body, allowedFields.register);
    if (error) {
      return res.status(400).json({ message: error });
    }

    try {
      const passwordHash = await argon2.hash(value.password, {
        type: argon2.argon2id,
      });
      const user = await UserModel.create({
        name: value.name,
        email: value.email,
        passwordHash,
      });
      await regenerateSession(req, user._id);
      return res.status(201).json({ user: publicUser(user) });
    } catch (writeError) {
      if (writeError.code === 11000) {
        return res.status(409).json({ message: "Email already registered" });
      }

      const errorType =
        writeError instanceof Error ? writeError.name : "UnknownError";
      console.error(`User registration failed (${errorType})`);
      return res.status(500).json({ message: "Failed to register account" });
    }
  });

  router.post("/login", trustedOrigin, authRateLimit, async (req, res) => {
    const { value, error } = validateBody(req.body, allowedFields.login);
    if (error) {
      return res.status(400).json({ message: error });
    }

    try {
      const user = await UserModel.findOne({ email: value.email }).select(
        "+passwordHash +isDemo"
      );
      if (!user || !(await argon2.verify(user.passwordHash, value.password))) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      await regenerateSession(req, user._id);
      return res.status(200).json({ user: publicUser(user) });
    } catch (loginError) {
      const errorType =
        loginError instanceof Error ? loginError.name : "UnknownError";
      console.error(`User login failed (${errorType})`);
      return res.status(500).json({ message: "Failed to log in" });
    }
  });

  router.post("/demo", trustedOrigin, authRateLimit, async (req, res) => {
    if (
      req.body !== undefined &&
      (!req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        Object.keys(req.body).length > 0)
    ) {
      return res.status(400).json({ message: "Invalid request body" });
    }

    if (
      typeof demoUserId !== "string" ||
      !/^[a-f\d]{24}$/i.test(demoUserId)
    ) {
      return res.status(404).json({ message: "Demo mode is not available" });
    }

    try {
      const user = await UserModel.findById(demoUserId).select(
        "_id name email +isDemo"
      );
      if (!user || user.isDemo !== true) {
        return res.status(404).json({ message: "Demo mode is not available" });
      }

      await regenerateSession(req, user._id);
      return res.status(200).json({ user: publicUser(user) });
    } catch (demoError) {
      const errorType =
        demoError instanceof Error ? demoError.name : "UnknownError";
      console.error(`Demo login failed (${errorType})`);
      return res.status(500).json({ message: "Failed to open demo session" });
    }
  });

  router.post("/logout", trustedOrigin, async (req, res) => {
    if (
      req.body !== undefined &&
      (!req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        Object.keys(req.body).length > 0)
    ) {
      return res.status(400).json({ message: "Invalid request body" });
    }

    try {
      await destroySession(req);
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: production ? "none" : "lax",
        secure: production,
      });
      return res.status(204).end();
    } catch (logoutError) {
      const errorType =
        logoutError instanceof Error ? logoutError.name : "UnknownError";
      console.error(`User logout failed (${errorType})`);
      return res.status(500).json({ message: "Failed to log out" });
    }
  });

  router.get("/session", async (req, res) => {
    if (!req.session?.userId) {
      return res.status(200).json({ user: null });
    }

    try {
      const user = await UserModel.findById(req.session.userId).select(
        "name email +isDemo"
      );
      if (!user) {
        await destroySession(req);
        return res.status(200).json({ user: null });
      }
      return res.status(200).json({ user: publicUser(user) });
    } catch (sessionError) {
      const errorType =
        sessionError instanceof Error ? sessionError.name : "UnknownError";
      console.error(`Session lookup failed (${errorType})`);
      return res.status(500).json({ message: "Failed to check session" });
    }
  });

  return router;
}

const router = createAuthRouter();
router.createAuthRouter = createAuthRouter;
router.validateBody = validateBody;

module.exports = router;
