const assert = require("node:assert/strict");
const test = require("node:test");
const { sanitizeMongoError } = require("../config/db");

test("sanitizes MongoDB connection diagnostics without exposing credentials", () => {
  const mongoUri =
    "mongodb+srv://demo%40account:secret%40password@cluster.example/taskflow?authToken=another-secret";
  const connectionError = new Error(
    `Connection failed for ${mongoUri}; username=demo@account password=secret@password`
  );
  connectionError.name = "MongoServerSelectionError";
  connectionError.code = "ECONNREFUSED";
  connectionError.stack += `\n    at connect (username=demo@account, password=secret@password)`;

  const details = sanitizeMongoError(connectionError, mongoUri);
  const formatted = JSON.stringify(details);

  assert.equal(details.name, "MongoServerSelectionError");
  assert.equal(details.code, "ECONNREFUSED");
  assert.match(details.message, /Connection failed/);
  assert.match(details.stack, /at connect/);
  assert.doesNotMatch(
    formatted,
    /mongodb\+srv|demo%40account|demo@account|secret%40password|secret@password|another-secret/
  );
});
