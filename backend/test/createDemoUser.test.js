const assert = require("node:assert/strict");
const argon2 = require("argon2");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  DemoSetupError,
  ensureDemoUser,
  persistDemoUserId,
  runSetup,
  validateDemoConfig,
} = require("../scripts/createDemoUser");

const demoPassword = "a-private-demo-password";
const demoId = "000000000000000000000001";

const validEnv = {
  DEMO_USER_NAME: " TaskFlow Demo ",
  DEMO_USER_EMAIL: " Demo@Example.com ",
  DEMO_USER_PASSWORD: demoPassword,
};

function createMemoryModels({ user = null, ownsData = false } = {}) {
  const users = user ? [user] : [];
  let nextId = users.length + 1;
  const UserModel = {
    findOne(filter) {
      return {
        select: async () =>
          users.find((candidate) => candidate.email === filter.email) || null,
      };
    },
    async create(userData) {
      if (users.some((candidate) => candidate.email === userData.email)) {
        const error = new Error("Duplicate email");
        error.code = 11000;
        throw error;
      }
      const created = {
        ...userData,
        _id: String(nextId++).padStart(24, "0"),
      };
      users.push(created);
      return created;
    },
    findOneAndUpdate(filter, updates) {
      return {
        select: async () => {
          const found = users.find(
            (candidate) =>
              String(candidate._id) === String(filter._id) &&
              candidate.email === filter.email &&
              candidate.passwordHash === filter.passwordHash &&
              candidate.isDemo !== true
          );
          if (!found) {
            return null;
          }
          Object.assign(found, updates.$set);
          return found;
        },
      };
    },
    all() {
      return users;
    },
  };
  const dataModel = {
    async exists() {
      return ownsData ? { _id: "000000000000000000000099" } : null;
    },
  };

  return {
    UserModel,
    TaskModel: dataModel,
    ActivityModel: dataModel,
    TeamMemberModel: dataModel,
  };
}

test("requires valid setup values without echoing their contents", () => {
  assert.throws(
    () => validateDemoConfig({}),
    (error) =>
      error instanceof DemoSetupError &&
      /DEMO_USER_NAME, DEMO_USER_EMAIL, and DEMO_USER_PASSWORD/.test(
        error.message
      )
  );
  assert.throws(
    () =>
      validateDemoConfig({
        ...validEnv,
        DEMO_USER_PASSWORD: "short",
      }),
    /DEMO_USER_PASSWORD must be between 12 and 128 characters/
  );
});

test("requires MongoDB configuration before connecting", async () => {
  let connectCalled = false;
  await assert.rejects(
    runSetup({
      env: validEnv,
      connect: async () => {
        connectCalled = true;
      },
      disconnect: async () => {},
    }),
    /MONGODB_URI is required to set up the demo user/
  );
  assert.equal(connectCalled, false);
});

test("creates a dedicated demo account with an Argon2id hash", async () => {
  const models = createMemoryModels();
  const user = await ensureDemoUser({ env: validEnv, ...models });

  assert.equal(user._id, demoId);
  assert.equal(user.name, "TaskFlow Demo");
  assert.equal(user.email, "demo@example.com");
  assert.equal(user.isDemo, true);
  assert.match(user.passwordHash, /^\$argon2id\$/);
  assert.equal(user.passwordHash === demoPassword, false);
  assert.equal(await argon2.verify(user.passwordHash, demoPassword), true);
  assert.equal(Object.hasOwn(user, "password"), false);
});

test("is repeatable for the same verified demo account", async () => {
  const models = createMemoryModels();
  const firstUser = await ensureDemoUser({ env: validEnv, ...models });
  const savedPasswordHash = firstUser.passwordHash;
  const secondUser = await ensureDemoUser({
    env: { ...validEnv, DEMO_USER_ID: firstUser._id },
    ...models,
  });

  assert.equal(secondUser._id, firstUser._id);
  assert.equal(models.UserModel.all().length, 1);
  assert.equal(secondUser.passwordHash, savedPasswordHash);
});

test("promotes only an explicitly identified, verified account without owned data", async () => {
  const passwordHash = await argon2.hash(demoPassword, {
    type: argon2.argon2id,
  });
  const existingUser = {
    _id: demoId,
    name: "TaskFlow Demo",
    email: "demo@example.com",
    passwordHash,
    isDemo: false,
  };
  const models = createMemoryModels({ user: existingUser });

  await assert.rejects(
    ensureDemoUser({ env: validEnv, ...models }),
    /Set DEMO_USER_ID to its verified ObjectId/
  );
  await assert.rejects(
    ensureDemoUser({
      env: { ...validEnv, DEMO_USER_ID: "000000000000000000000002" },
      ...models,
    }),
    /DEMO_USER_ID does not match the account/
  );
  assert.equal(existingUser.isDemo, false);

  const user = await ensureDemoUser({
    env: { ...validEnv, DEMO_USER_ID: demoId },
    ...models,
  });
  assert.equal(user.isDemo, true);
  assert.equal(user.passwordHash, passwordHash);
  assert.equal(user.email, "demo@example.com");
});

test("refuses existing accounts with a mismatched password or owned workspace data", async () => {
  const passwordHash = await argon2.hash(demoPassword, {
    type: argon2.argon2id,
  });
  const existingUser = {
    _id: demoId,
    name: "TaskFlow Demo",
    email: "demo@example.com",
    passwordHash,
    isDemo: false,
  };
  const models = createMemoryModels({ user: existingUser });

  await assert.rejects(
    ensureDemoUser({
      env: {
        ...validEnv,
        DEMO_USER_ID: demoId,
        DEMO_USER_PASSWORD: "a-different-demo-password",
      },
      ...models,
    }),
    /does not verify the existing account/
  );
  assert.equal(existingUser.isDemo, false);

  const modelsWithData = createMemoryModels({
    user: existingUser,
    ownsData: true,
  });
  await assert.rejects(
    ensureDemoUser({
      env: { ...validEnv, DEMO_USER_ID: demoId },
      ...modelsWithData,
    }),
    /owns workspace data and cannot be promoted/
  );
  assert.equal(existingUser.isDemo, false);
  assert.equal(existingUser.passwordHash, passwordHash);
});

test("updates only one DEMO_USER_ID entry in the local environment file", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "taskflow-demo-"));
  const envFile = path.join(directory, ".env");
  const existingContent =
    "MONGODB_URI=local-only-value\r\nDEMO_USER_ID=\r\nSESSION_SECRET=placeholder\r\nDEMO_USER_ID=old-id\r\n";

  try {
    await fs.writeFile(envFile, existingContent, "utf8");
    await persistDemoUserId(envFile, demoId);
    const updatedContent = await fs.readFile(envFile, "utf8");

    assert.match(updatedContent, /MONGODB_URI=local-only-value/);
    assert.match(updatedContent, /SESSION_SECRET=placeholder/);
    assert.equal(
      updatedContent.match(/^DEMO_USER_ID=/gm)?.length,
      1
    );
    assert.match(updatedContent, new RegExp(`^DEMO_USER_ID=${demoId}$`, "m"));

    await persistDemoUserId(envFile, demoId);
    assert.equal(await fs.readFile(envFile, "utf8"), updatedContent);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
