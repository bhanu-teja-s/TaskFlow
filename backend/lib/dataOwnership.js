const ownerMissingFilter = {
  $or: [{ owner: { $exists: false } }, { owner: null }],
};

const ownedModels = [
  ["tasks", (models) => models.TaskModel],
  ["activities", (models) => models.ActivityModel],
  ["team members", (models) => models.TeamMemberModel],
];

function ownershipError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

async function assertNoUnknownOwners(models) {
  for (const [label, selectModel] of ownedModels) {
    const Model = selectModel(models);
    const ownerIds = await Model.distinct("owner", {
      owner: { $exists: true, $ne: null },
    });
    for (const ownerId of ownerIds) {
      if (!(await models.UserModel.exists({ _id: ownerId }))) {
        throw ownershipError(
          "OWNERSHIP_DATA_INCONSISTENT",
          `Unknown owner found in ${label}`
        );
      }
    }
  }
}

async function assertOwnershipReady(models) {
  await assertNoUnknownOwners(models);

  for (const [label, selectModel] of ownedModels) {
    if (await selectModel(models).exists(ownerMissingFilter)) {
      throw ownershipError(
        "OWNERSHIP_MIGRATION_REQUIRED",
        `Unowned ${label} remain; run the explicit ownership migration before starting the API`
      );
    }
  }
}

async function ensureTeamMemberOwnerIndex(TeamMemberModel) {
  await TeamMemberModel.collection.createIndex(
    { owner: 1, email: 1 },
    { unique: true, name: "owner_1_email_1" }
  );

  const indexes = await TeamMemberModel.collection.indexes();
  const legacyEmailIndex = indexes.find(
    (index) =>
      index.unique === true &&
      Object.keys(index.key).length === 1 &&
      index.key.email === 1
  );
  if (legacyEmailIndex) {
    await TeamMemberModel.collection.dropIndex(legacyEmailIndex.name);
  }
}

async function migrateLegacyOwnership(models, ownerId) {
  if (typeof ownerId !== "string" || !/^[a-f\d]{24}$/i.test(ownerId)) {
    throw new Error("A valid explicit bootstrap owner ID is required");
  }

  const owner = await models.UserModel.findById(ownerId).select("_id");
  if (!owner) {
    throw new Error("The explicit bootstrap owner does not exist");
  }

  await assertNoUnknownOwners(models);

  const session = await models.TaskModel.db.startSession();
  const migrated = {};
  try {
    await session.withTransaction(async () => {
      for (const [label, selectModel] of ownedModels) {
        const result = await selectModel(models).updateMany(
          ownerMissingFilter,
          { $set: { owner: owner._id } },
          { session }
        );
        migrated[label] = result.modifiedCount;
      }
    });
  } finally {
    await session.endSession();
  }

  await ensureTeamMemberOwnerIndex(models.TeamMemberModel);
  await assertOwnershipReady(models);
  return migrated;
}

module.exports = {
  assertOwnershipReady,
  ensureTeamMemberOwnerIndex,
  migrateLegacyOwnership,
};
