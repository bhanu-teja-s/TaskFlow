require("dotenv").config({
  path: require("node:path").join(__dirname, "..", ".env"),
});

const argon2 = require("argon2");
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { sanitizeMongoError } = connectDB;
const User = require("../models/User");
const Task = require("../models/Task");
const Activity = require("../models/Activity");
const TeamMember = require("../models/TeamMember");

const envFilePath = path.join(__dirname, "..", ".env");
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const objectIdPattern = /^[a-f\d]{24}$/i;

class DemoSetupError extends Error {}

function validateDemoConfig(env) {
  const name =
    typeof env.DEMO_USER_NAME === "string" ? env.DEMO_USER_NAME.trim() : "";
  const email =
    typeof env.DEMO_USER_EMAIL === "string"
      ? env.DEMO_USER_EMAIL.trim().toLowerCase()
      : "";
  const password = env.DEMO_USER_PASSWORD;
  const configuredId =
    typeof env.DEMO_USER_ID === "string" ? env.DEMO_USER_ID.trim() : "";

  if (!name || !email || typeof password !== "string" || !password) {
    throw new DemoSetupError(
      "DEMO_USER_NAME, DEMO_USER_EMAIL, and DEMO_USER_PASSWORD are required"
    );
  }
  if (name.length > 100) {
    throw new DemoSetupError(
      "DEMO_USER_NAME cannot exceed 100 characters"
    );
  }
  if (email.length > 254 || !emailPattern.test(email)) {
    throw new DemoSetupError("DEMO_USER_EMAIL must be a valid email address");
  }
  if (password.length < 12 || password.length > 128) {
    throw new DemoSetupError(
      "DEMO_USER_PASSWORD must be between 12 and 128 characters"
    );
  }
  if (configuredId && !objectIdPattern.test(configuredId)) {
    throw new DemoSetupError(
      "DEMO_USER_ID must be a 24-character ObjectId when configured"
    );
  }

  return {
    name,
    email,
    password,
    configuredId: configuredId || null,
  };
}

function findUserByEmail(UserModel, email) {
  return UserModel.findOne({ email }).select(
    "name email +passwordHash +isDemo"
  );
}

async function hasOwnedData(models, userId) {
  const [task, activity, teamMember] = await Promise.all([
    models.TaskModel.exists({ owner: userId }),
    models.ActivityModel.exists({ owner: userId }),
    models.TeamMemberModel.exists({ owner: userId }),
  ]);
  return Boolean(task || activity || teamMember);
}

async function verifyOrPromoteExistingUser(user, config, models) {
  const userId = String(user._id);
  if (config.configuredId && config.configuredId.toLowerCase() !== userId.toLowerCase()) {
    throw new DemoSetupError(
      "DEMO_USER_ID does not match the account found by DEMO_USER_EMAIL"
    );
  }
  if (user.name !== config.name) {
    throw new DemoSetupError(
      "The existing account name does not match DEMO_USER_NAME"
    );
  }

  let passwordMatches = false;
  try {
    passwordMatches = await argon2.verify(user.passwordHash, config.password);
  } catch {
    passwordMatches = false;
  }
  if (!passwordMatches) {
    throw new DemoSetupError(
      "DEMO_USER_PASSWORD does not verify the existing account; no changes made"
    );
  }

  if (user.isDemo === true) {
    return user;
  }

  if (!config.configuredId) {
    throw new DemoSetupError(
      "The existing account is not a demo account. Set DEMO_USER_ID to its verified ObjectId to explicitly authorize promotion, or use a new dedicated email"
    );
  }
  if (await hasOwnedData(models, user._id)) {
    throw new DemoSetupError(
      "The existing account owns workspace data and cannot be promoted; use a dedicated demo account"
    );
  }

  const promotedUser = await models.UserModel.findOneAndUpdate(
    {
      _id: user._id,
      email: config.email,
      passwordHash: user.passwordHash,
      isDemo: { $ne: true },
    },
    { $set: { isDemo: true } },
    { new: true, runValidators: true }
  ).select("name email +isDemo");

  if (!promotedUser || promotedUser.isDemo !== true) {
    throw new DemoSetupError(
      "The existing account changed during setup; no changes made"
    );
  }
  return promotedUser;
}

async function ensureDemoUser({
  env = process.env,
  UserModel = User,
  TaskModel = Task,
  ActivityModel = Activity,
  TeamMemberModel = TeamMember,
} = {}) {
  const config = validateDemoConfig(env);
  const models = { UserModel, TaskModel, ActivityModel, TeamMemberModel };
  const existingUser = await findUserByEmail(UserModel, config.email);

  if (existingUser) {
    return verifyOrPromoteExistingUser(existingUser, config, models);
  }
  if (config.configuredId) {
    throw new DemoSetupError(
      "DEMO_USER_ID does not match an account found by DEMO_USER_EMAIL"
    );
  }

  const passwordHash = await argon2.hash(config.password, {
    type: argon2.argon2id,
  });
  try {
    return await UserModel.create({
      name: config.name,
      email: config.email,
      passwordHash,
      isDemo: true,
    });
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    const racedUser = await findUserByEmail(UserModel, config.email);
    if (!racedUser) {
      throw new DemoSetupError(
        "A demo account with this email could not be verified safely"
      );
    }
    return verifyOrPromoteExistingUser(racedUser, config, models);
  }
}

async function persistDemoUserId(filePath, userId) {
  if (typeof userId !== "string" || !objectIdPattern.test(userId)) {
    throw new DemoSetupError("The demo account has an invalid ObjectId");
  }

  let contents = "";
  try {
    contents = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  const newline = contents.includes("\r\n") ? "\r\n" : "\n";
  const hadFinalNewline = contents.endsWith("\n");
  const lines = contents ? contents.split(/\r?\n/) : [];
  let replaced = false;
  const updatedLines = [];
  for (const line of lines) {
    if (/^\s*DEMO_USER_ID\s*=/.test(line)) {
      if (!replaced) {
        updatedLines.push(`DEMO_USER_ID=${userId}`);
        replaced = true;
      }
      continue;
    }
    updatedLines.push(line);
  }
  if (!replaced) {
    updatedLines.push(`DEMO_USER_ID=${userId}`);
  }

  let updatedContents = updatedLines.join(newline);
  if ((hadFinalNewline || !contents) && !updatedContents.endsWith(newline)) {
    updatedContents += newline;
  }
  await fs.writeFile(filePath, updatedContents, "utf8");
}

async function runSetup({
  env = process.env,
  envPath = envFilePath,
  connect = connectDB,
  disconnect = () => mongoose.disconnect(),
} = {}) {
  validateDemoConfig(env);
  if (typeof env.MONGODB_URI !== "string" || !env.MONGODB_URI.trim()) {
    throw new DemoSetupError("MONGODB_URI is required to set up the demo user");
  }
  await connect();
  try {
    const user = await ensureDemoUser({ env });
    const userId = String(user._id);
    await persistDemoUserId(envPath, userId);
    process.env.DEMO_USER_ID = userId;
    return userId;
  } finally {
    await disconnect();
  }
}

async function main() {
  try {
    const userId = await runSetup();
    console.log("Dedicated TaskFlow demo account is ready.");
    console.log(`DEMO_USER_ID=${userId}`);
    console.log("Restart the backend to enable the demo login endpoint.");
  } catch (error) {
    if (error instanceof DemoSetupError) {
      console.error(error.message);
    } else {
      const details = sanitizeMongoError(error, process.env.MONGODB_URI);
      console.error(
        `Demo user setup failed (name=${details.name}, code=${details.code}): ${details.message}`
      );
    }
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  DemoSetupError,
  ensureDemoUser,
  main,
  persistDemoUserId,
  runSetup,
  validateDemoConfig,
};
