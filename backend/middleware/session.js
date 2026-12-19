const session = require("express-session");
const { MongoStore } = require("connect-mongo");

const SESSION_COOKIE_NAME = "taskflow.sid";
const SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function createSessionMiddleware({
  secret = process.env.SESSION_SECRET,
  mongoUrl = process.env.MONGODB_URI,
  store,
  production = process.env.NODE_ENV === "production",
} = {}) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  }
  if (!store && !mongoUrl) {
    throw new Error("MONGODB_URI is required for the session store");
  }

  const sessionStore =
    store ||
    MongoStore.create({
      mongoUrl,
      collectionName: "sessions",
      ttl: SESSION_MAX_AGE_MS / 1000,
      autoRemove: "native",
    });

  return session({
    name: SESSION_COOKIE_NAME,
    secret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: production ? "none" : "lax",
      secure: production,
      maxAge: SESSION_MAX_AGE_MS,
    },
  });
}

module.exports = {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_MS,
  createSessionMiddleware,
};
