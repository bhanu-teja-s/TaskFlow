const assert = require("node:assert/strict");
const test = require("node:test");
const {
  assertOwnershipReady,
  migrateLegacyOwnership,
} = require("../lib/dataOwnership");

const OWNER_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_OWNER_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";

function createMemoryModel(documents = []) {
  const Model = {
    documents,
    async exists(filter) {
      if (filter.$or) {
        return (
          documents.find(
            (document) =>
              !Object.prototype.hasOwnProperty.call(document, "owner") ||
              document.owner === null
          ) || null
        );
      }
      return documents.some(
        (document) => String(document._id) === String(filter._id)
      )
        ? { _id: filter._id }
        : null;
    },
    async distinct(field, filter) {
      const values = documents
        .filter(
          (document) =>
            document[field] !== undefined &&
            document[field] !== null &&
            (!filter || document[field] !== null)
        )
        .map((document) => String(document[field]));
      return [...new Set(values)];
    },
    async updateMany(filter, update) {
      const unowned = documents.filter(
        (document) =>
          !Object.prototype.hasOwnProperty.call(document, "owner") ||
          document.owner === null
      );
      for (const document of unowned) {
        Object.assign(document, update.$set);
      }
      return { modifiedCount: unowned.length };
    },
  };
  return Model;
}

function createModels() {
  const users = [{ _id: OWNER_ID }, { _id: OTHER_OWNER_ID }];
  const TaskModel = createMemoryModel([
    { _id: "task-legacy" },
    { _id: "task-owned", owner: OTHER_OWNER_ID },
  ]);
  const ActivityModel = createMemoryModel([{ _id: "activity-legacy" }]);
  const TeamMemberModel = createMemoryModel([{ _id: "member-legacy" }]);

  TeamMemberModel.indexes = [
    { name: "_id_", key: { _id: 1 } },
    { name: "email_1", key: { email: 1 }, unique: true },
  ];
  TeamMemberModel.collection = {
    async createIndex(key, options) {
      if (!TeamMemberModel.indexes.some((index) => index.name === options.name)) {
        TeamMemberModel.indexes.push({
          name: options.name,
          key,
          unique: options.unique,
        });
      }
      return options.name;
    },
    async indexes() {
      return TeamMemberModel.indexes;
    },
    async dropIndex(name) {
      TeamMemberModel.indexes = TeamMemberModel.indexes.filter(
        (index) => index.name !== name
      );
    },
  };

  const session = {
    async withTransaction(operation) {
      await operation();
    },
    async endSession() {},
  };
  TaskModel.db = {
    async startSession() {
      return session;
    },
  };

  const UserModel = {
    findById(id) {
      return {
        select: async () =>
          users.find((user) => String(user._id) === String(id)) || null,
      };
    },
    async exists(filter) {
      return users.some(
        (user) => String(user._id) === String(filter._id)
      )
        ? { _id: filter._id }
        : null;
    },
  };

  return { UserModel, TaskModel, ActivityModel, TeamMemberModel };
}

test("requires an explicit valid bootstrap owner and never guesses", async () => {
  const models = createModels();

  await assert.rejects(
    migrateLegacyOwnership(models),
    /explicit bootstrap owner ID is required/
  );
  await assert.rejects(
    migrateLegacyOwnership(models, "cccccccccccccccccccccccc"),
    /explicit bootstrap owner does not exist/
  );
  await assert.rejects(
    assertOwnershipReady(models),
    /Unowned tasks remain/
  );
  assert.equal(Object.hasOwn(models.TaskModel.documents[0], "owner"), false);
});

test("assigns only unowned legacy records to the explicitly selected owner", async () => {
  const models = createModels();
  const migrated = await migrateLegacyOwnership(models, OWNER_ID);

  assert.deepEqual(migrated, {
    tasks: 1,
    activities: 1,
    "team members": 1,
  });
  assert.equal(models.TaskModel.documents[0].owner, OWNER_ID);
  assert.equal(models.TaskModel.documents[1].owner, OTHER_OWNER_ID);
  assert.equal(models.ActivityModel.documents[0].owner, OWNER_ID);
  assert.equal(models.TeamMemberModel.documents[0].owner, OWNER_ID);
  assert.equal(
    models.TeamMemberModel.indexes.some((index) => index.name === "email_1"),
    false
  );
  assert.equal(
    models.TeamMemberModel.indexes.some(
      (index) => index.name === "owner_1_email_1" && index.unique
    ),
    true
  );
  await assertOwnershipReady(models);
});

test("fails closed when a record refers to a nonexistent owner", async () => {
  const models = createModels();
  models.ActivityModel.documents[0].owner = "cccccccccccccccccccccccc";

  await assert.rejects(
    assertOwnershipReady(models),
    /Unknown owner found in activities/
  );
  await assert.rejects(
    migrateLegacyOwnership(models, OWNER_ID),
    /Unknown owner found in activities/
  );
});
