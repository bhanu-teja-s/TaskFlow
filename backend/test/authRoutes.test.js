const assert = require("node:assert/strict");
const { once } = require("node:events");
const argon2 = require("argon2");
const expressSession = require("express-session");
const test = require("node:test");
const { createApp, getAllowedOrigins } = require("../server");
const User = require("../models/User");

const allowedOrigin = "http://localhost:5173";
const sessionSecret = "test-session-secret-with-more-than-32-characters";
const testPassword = "correct-horse-battery-staple";
const demoUserId = "000000000000000000000001";

function createMemoryUserModel() {
  const users = [];
  let nextId = 1;

  return {
    async create(userData) {
      if (users.some((user) => user.email === userData.email)) {
        const error = new Error("Duplicate email");
        error.code = 11000;
        throw error;
      }

      const user = {
        ...userData,
        isDemo: userData.isDemo ?? false,
        _id: String(nextId++).padStart(24, "0"),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      users.push(user);
      return user;
    },
    findOne(filter) {
      return {
        select: async () =>
          users.find((user) => user.email === filter.email) || null,
      };
    },
    findById(id) {
      return {
        select: async () =>
          users.find((user) => user._id === String(id)) || null,
      };
    },
    all() {
      return users;
    },
  };
}

let server;
let baseUrl;
let UserModel;

test.beforeEach(async (context) => {
  UserModel = createMemoryUserModel();
  const productionMode =
    context.name === "sets Secure and SameSite=None cookies in production";
  const app = createApp({
    UserModel,
    sessionStore: new expressSession.MemoryStore(),
    sessionSecret,
    mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
    allowedOrigins: [allowedOrigin],
    rateLimitMax:
      context.name === "rate limits registration and login attempts" ? 2 : 20,
    production: productionMode,
    demoUserId:
      context.name === "returns unavailable when demo mode is disabled"
        ? ""
        : demoUserId,
  });
  if (productionMode) {
    app.set("trust proxy", 1);
  }
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
});

test.afterEach(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

function sessionCookie(response) {
  const setCookie = response.headers.get("set-cookie");
  return setCookie ? setCookie.split(";")[0] : null;
}

async function sendJson(
  path,
  method,
  body,
  cookie,
  origin = allowedOrigin,
  forwardedProtocol
) {
  const headers = { Origin: origin };
  if (forwardedProtocol) {
    headers["X-Forwarded-Proto"] = forwardedProtocol;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (cookie) {
    headers.Cookie = cookie;
  }

  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function register(overrides = {}) {
  return sendJson("/register", "POST", {
    name: "  Alex Morgan  ",
    email: "  Alex@Example.com ",
    password: testPassword,
    ...overrides,
  });
}

test("registers normalized users with an Argon2id hash and safe response", async () => {
  const response = await register();
  const result = await response.json();
  const storedUser = UserModel.all()[0];

  assert.equal(response.status, 201);
  assert.equal(result.user.name, "Alex Morgan");
  assert.equal(result.user.email, "alex@example.com");
  assert.equal(Object.hasOwn(result.user, "passwordHash"), false);
  assert.equal(Object.hasOwn(result.user, "password"), false);
  assert.match(storedUser.passwordHash, /^\$argon2id\$/);
  assert.equal(await argon2.verify(storedUser.passwordHash, testPassword), true);
  assert.ok(sessionCookie(response));
  assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
});

test("creates a normal session only for the configured verified demo user", async () => {
  await register();
  const demoUser = UserModel.all()[0];
  demoUser.isDemo = true;

  const response = await sendJson("/demo", "POST");
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result.user, {
    id: demoUserId,
    name: "Alex Morgan",
    email: "alex@example.com",
    isDemo: true,
  });
  assert.equal(Object.hasOwn(result.user, "passwordHash"), false);
  const cookie = sessionCookie(response);
  assert.ok(cookie);

  const sessionResponse = await sendJson("/session", "GET", undefined, cookie);
  assert.equal((await sessionResponse.json()).user.isDemo, true);

  const logoutResponse = await sendJson("/logout", "POST", undefined, cookie);
  assert.equal(logoutResponse.status, 204);
});

test("regular login preserves the demo designation for a configured demo account", async () => {
  await register();
  UserModel.all()[0].isDemo = true;

  const response = await sendJson("/login", "POST", {
    email: "alex@example.com",
    password: testPassword,
  });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.isDemo, true);
});

test("does not allow demo access when demo mode is disabled", async () => {
  const response = await sendJson("/demo", "POST");

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    message: "Demo mode is not available",
  });
});

test("rejects unverified and visitor-selected demo accounts", async () => {
  await register();
  const demoUser = UserModel.all()[0];
  const unverifiedResponse = await sendJson("/demo", "POST");
  assert.equal(unverifiedResponse.status, 404);

  demoUser.isDemo = true;
  const otherAccountResponse = await register({
    email: "other@example.com",
  });
  const otherAccountId = UserModel.all()[1]._id;
  assert.equal(otherAccountResponse.status, 201);

  const selectedAccountResponse = await sendJson("/demo", "POST", {
    userId: otherAccountId,
  });
  assert.equal(selectedAccountResponse.status, 400);
  assert.deepEqual(await selectedAccountResponse.json(), {
    message: "Invalid request body",
  });

  const fixedAccountResponse = await sendJson("/demo", "POST");
  assert.equal(fixedAccountResponse.status, 200);
  assert.equal((await fixedAccountResponse.json()).user.id, demoUserId);
});

test("User schema normalizes email and excludes password hashes from JSON", () => {
  const user = new User({
    name: "Alex Morgan",
    email: "  Alex@Example.com ",
    passwordHash: "not-a-real-hash",
  });

  assert.equal(user.email, "alex@example.com");
  assert.equal(User.schema.path("email").options.unique, true);
  assert.equal(User.schema.path("passwordHash").options.select, false);
  assert.equal(User.schema.path("isDemo").options.default, false);
  assert.equal(User.schema.path("isDemo").options.select, false);
  assert.equal(user.isDemo, false);
  assert.equal(Object.hasOwn(user.toJSON(), "passwordHash"), false);
});

test("requires a sufficiently long session secret", () => {
  assert.throws(
    () =>
      createApp({
        UserModel,
        sessionStore: new expressSession.MemoryStore(),
        sessionSecret: "short",
        allowedOrigins: [allowedOrigin],
      }),
    /SESSION_SECRET must contain at least 32 characters/
  );
});

test("uses localhost only in development and requires HTTPS frontend in production", () => {
  const previousFrontendUrl = process.env.FRONTEND_URL;
  try {
    delete process.env.FRONTEND_URL;
    assert.deepEqual(getAllowedOrigins(false), ["http://localhost:5173"]);
    assert.throws(
      () => getAllowedOrigins(true),
      /FRONTEND_URL must be configured in production/
    );

    process.env.FRONTEND_URL = "http://frontend.example";
    assert.throws(
      () => getAllowedOrigins(true),
      /valid HTTPS URL without credentials/
    );

    process.env.FRONTEND_URL = "https://frontend.example";
    assert.deepEqual(getAllowedOrigins(true), ["https://frontend.example"]);
  } finally {
    if (previousFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = previousFrontendUrl;
    }
  }
});

test("sets Secure and SameSite=None cookies in production", async () => {
  const response = await sendJson(
    "/register",
    "POST",
    {
      name: "Alex Morgan",
      email: "alex@example.com",
      password: testPassword,
    },
    undefined,
    allowedOrigin,
    "https"
  );

  assert.equal(response.status, 201);
  assert.match(response.headers.get("set-cookie"), /Secure/i);
  assert.match(response.headers.get("set-cookie"), /SameSite=None/i);
});

test("rejects duplicate email addresses case-insensitively", async () => {
  assert.equal((await register()).status, 201);

  const response = await register({ email: "ALEX@example.com" });

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    message: "Email already registered",
  });
  assert.equal(UserModel.all().length, 1);
});

test("rejects invalid credentials with a generic response", async () => {
  assert.equal(
    (
      await sendJson("/login", "POST", {
        email: "missing@example.com",
        password: testPassword,
      })
    ).status,
    401
  );
  await register();

  const response = await sendJson("/login", "POST", {
    email: "alex@example.com",
    password: "incorrect-password",
  });

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    message: "Invalid email or password",
  });
});

test("checks and destroys the authenticated session on logout", async () => {
  const initialCheck = await sendJson("/session", "GET");
  assert.equal(initialCheck.status, 200);
  assert.deepEqual(await initialCheck.json(), { user: null });

  const loginResponse = await register();
  const cookie = sessionCookie(loginResponse);
  assert.ok(cookie);

  const sessionResponse = await sendJson("/session", "GET", undefined, cookie);
  assert.equal(sessionResponse.status, 200);
  assert.deepEqual((await sessionResponse.json()).user, {
    id: "000000000000000000000001",
    name: "Alex Morgan",
    email: "alex@example.com",
  });

  const logoutResponse = await sendJson(
    "/logout",
    "POST",
    undefined,
    cookie
  );
  assert.equal(logoutResponse.status, 204);
  assert.match(logoutResponse.headers.get("set-cookie"), /Expires=Thu, 01 Jan 1970/i);

  const afterLogout = await sendJson("/session", "GET", undefined, cookie);
  assert.deepEqual(await afterLogout.json(), { user: null });
});

test("regenerates the session identifier when logging in", async () => {
  const registered = await register();
  const originalCookie = sessionCookie(registered);
  const loginResponse = await sendJson(
    "/login",
    "POST",
    { email: "alex@example.com", password: testPassword },
    originalCookie
  );

  assert.equal(loginResponse.status, 200);
  assert.notEqual(sessionCookie(loginResponse), originalCookie);
});

test("rejects malformed, incomplete, invalid, and extra authentication fields", async () => {
  const cases = [
    { body: undefined, expected: "Invalid request body" },
    { body: null, expected: "Invalid request body" },
    { body: [], expected: "Invalid request body" },
    {
      body: { name: "Alex", email: "bad-email", password: testPassword },
      expected: "Invalid email address",
    },
    {
      body: { name: "Alex", email: "alex@example.com", password: "short" },
      expected: "Password must be between 12 and 128 characters",
    },
    {
      body: {
        name: "Alex",
        email: "alex@example.com",
        password: testPassword,
        extra: "not allowed",
      },
      expected: "Invalid request body",
    },
    {
      body: {
        name: " ",
        email: "alex@example.com",
        password: testPassword,
      },
      expected: "Name is required",
    },
  ];

  for (const { body, expected } of cases) {
    const response = await sendJson("/register", "POST", body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message: expected });
  }
  assert.equal(UserModel.all().length, 0);
});

test("requires an allowlisted Origin for cookie-authentication writes", async () => {
  const response = await sendJson(
    "/logout",
    "POST",
    undefined,
    undefined,
    "https://attacker.example"
  );

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    message: "Untrusted request origin",
  });
});

test("rejects request bodies on logout", async () => {
  const response = await sendJson("/logout", "POST", { unexpected: true });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    message: "Invalid request body",
  });
});

test("rate limits registration and login attempts", async () => {
  const request = () =>
    sendJson("/login", "POST", {
      email: "missing@example.com",
      password: testPassword,
    });

  assert.equal((await request()).status, 401);
  assert.equal((await request()).status, 401);
  const limited = await request();

  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), {
    message: "Too many authentication attempts. Try again later.",
  });
});
