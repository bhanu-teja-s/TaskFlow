require("dotenv").config({
  path: require("node:path").join(__dirname, "..", ".env"),
});

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Task = require("../models/Task");
const Activity = require("../models/Activity");
const TeamMember = require("../models/TeamMember");
const { migrateLegacyOwnership } = require("../lib/dataOwnership");

function parseOwnerId(args) {
  if (
    args.length !== 2 ||
    args[0] !== "--owner-user-id" ||
    !/^[a-f\d]{24}$/i.test(args[1])
  ) {
    throw new Error(
      "Usage: npm run migrate:ownership -- --owner-user-id <verified-user-object-id>"
    );
  }
  return args[1];
}

async function runMigration(ownerId) {
  await connectDB();
  try {
    return await migrateLegacyOwnership(
      {
        UserModel: User,
        TaskModel: Task,
        ActivityModel: Activity,
        TeamMemberModel: TeamMember,
      },
      ownerId
    );
  } finally {
    await mongoose.disconnect();
  }
}

async function main(args) {
  try {
    const counts = await runMigration(parseOwnerId(args));
    console.log(
      `Ownership migration complete: tasks=${counts.tasks}, activities=${counts.activities}, teamMembers=${counts["team members"]}`
    );
  } catch (error) {
    if (
      error instanceof Error &&
      /^(Usage:|A valid explicit|The explicit bootstrap owner|Unknown owner found|Unowned )/.test(
        error.message
      )
    ) {
      console.error(error.message);
    } else {
      const errorType = error instanceof Error ? error.name : "UnknownError";
      console.error(`Ownership migration failed (${errorType})`);
    }
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = { main, parseOwnerId, runMigration };
