const assert = require("node:assert/strict");
const connectMongo = require("connect-mongo");
const expressSession = require("express-session");
const test = require("node:test");
const { createSessionMiddleware } = require("../middleware/session");

test("initializes the MongoDB session store using connect-mongo's named export", () => {
  const originalCreate = connectMongo.MongoStore.create;
  const testStore = new expressSession.Store();
  let receivedOptions;
  connectMongo.MongoStore.create = (options) => {
    receivedOptions = options;
    return testStore;
  };

  try {
    const middleware = createSessionMiddleware({
      secret: "session-test-secret-with-at-least-32-characters",
      mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
    });

    assert.equal(typeof middleware, "function");
    assert.deepEqual(receivedOptions, {
      mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
      collectionName: "sessions",
      ttl: 14 * 24 * 60 * 60,
      autoRemove: "native",
    });
  } finally {
    connectMongo.MongoStore.create = originalCreate;
  }
});
