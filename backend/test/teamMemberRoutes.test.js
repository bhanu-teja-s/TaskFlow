const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const test = require("node:test");
const TeamMember = require("../models/TeamMember");
const teamMemberRoutes = require("../routes/teamMemberRoutes");

const { createTeamMemberRouter } = teamMemberRoutes;

const TEST_OWNER_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_OWNER_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";

function matchesFilter(document, filter = {}) {
  return Object.entries(filter).every(
    ([field, value]) => String(document[field]) === String(value)
  );
}

function createMemoryTeamMemberModel() {
  let members = [];
  let assignedMemberIds = new Set();
  let nextId = 1;
  let nextCreateError = null;
  let nextUpdateError = null;

  function createError(name, message) {
    const error = new Error(message);
    error.name = name;
    return error;
  }

  const TeamMemberModel = {
    find(filter) {
      const results = members.filter((member) => matchesFilter(member, filter));
      return {
        sort: async () =>
          [...results].sort(
            (left, right) => right.createdAt - left.createdAt
          ),
      };
    },
    async create(memberData) {
      if (nextCreateError) {
        const error = nextCreateError;
        nextCreateError = null;
        throw error;
      }
      if (
        members.some(
          (member) =>
            member.owner === memberData.owner &&
            member.email.toLowerCase() === memberData.email.toLowerCase()
        )
      ) {
        const error = createError("MongoServerError", "Duplicate email");
        error.code = 11000;
        throw error;
      }

      const member = {
        ...memberData,
        _id: String(nextId++).padStart(24, "0"),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      members.push(member);
      return member;
    },
    async findOneAndUpdate(filter, updates, options) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        throw createError("CastError", "Invalid team member ID");
      }
      if (!options || options.new !== true || options.runValidators !== true) {
        throw new Error("Update validators were not enabled");
      }
      if (nextUpdateError) {
        const error = nextUpdateError;
        nextUpdateError = null;
        throw error;
      }

      if (
        updates.email &&
        members.some(
          (member) =>
            member._id !== filter._id &&
            member.owner === filter.owner &&
            member.email.toLowerCase() === updates.email.toLowerCase()
        )
      ) {
        const error = createError("MongoServerError", "Duplicate email");
        error.code = 11000;
        throw error;
      }

      const member = members.find((item) => matchesFilter(item, filter));
      if (!member) {
        return null;
      }

      Object.assign(member, updates, { updatedAt: new Date() });
      return member;
    },
    async findOneAndDelete(filter) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        throw createError("CastError", "Invalid team member ID");
      }

      const index = members.findIndex((member) =>
        matchesFilter(member, filter)
      );
      return index === -1 ? null : members.splice(index, 1)[0];
    },
    failNextCreate(error) {
      nextCreateError = error;
    },
    failNextUpdate(error) {
      nextUpdateError = error;
    },
    seed(member) {
      members.push({ owner: TEST_OWNER_ID, ...member });
    },
    all() {
      return members;
    },
    reset() {
      members = [];
      nextId = 1;
      nextCreateError = null;
      nextUpdateError = null;
    },
  };

  const TaskModel = {
    async exists(filter) {
      return assignedMemberIds.has(`${filter.owner}:${filter.assignee}`)
        ? { _id: "000000000000000000000099" }
        : null;
    },
    assignTaskTo(memberId, owner = TEST_OWNER_ID) {
      assignedMemberIds.add(`${owner}:${memberId}`);
    },
  };

  TeamMemberModel.resetAll = () => {
    TeamMemberModel.reset();
    assignedMemberIds = new Set();
  };
  return { TeamMemberModel, TaskModel };
}

const { TeamMemberModel, TaskModel } = createMemoryTeamMemberModel();
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.auth = { userId: TEST_OWNER_ID };
  next();
});
app.use(
  "/api/team-members",
  createTeamMemberRouter(TeamMemberModel, TaskModel)
);
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid request body" });
  }
  return next(error);
});

let server;
let baseUrl;

test.before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}/api/team-members`;
});

test.beforeEach(() => {
  TeamMemberModel.resetAll();
});

test.after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function sendJson(url, method, body) {
  return fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function createMember(overrides = {}) {
  return sendJson(baseUrl, "POST", {
    name: "Alex Morgan",
    email: "alex@example.com",
    role: "Workspace member",
    ...overrides,
  });
}

test("lists team members", async () => {
  TeamMemberModel.seed({
    _id: "member-1",
    name: "Alex Morgan",
    email: "alex@example.com",
    role: "Workspace member",
    createdAt: new Date(),
  });
  TeamMemberModel.seed({
    _id: "bbbbbbbbbbbbbbbbbbbbbbbb",
    owner: OTHER_OWNER_ID,
    name: "Other owner member",
    email: "other@example.com",
    role: "Member",
    createdAt: new Date(),
  });

  const response = await fetch(baseUrl);

  assert.equal(response.status, 200);
  const members = await response.json();
  assert.equal(members.length, 1);
  assert.equal(members[0]._id, "member-1");
  assert.equal(members[0].name, "Alex Morgan");
});

test("cannot list, update, or delete another owner's team member", async () => {
  const foreignMemberId = "cccccccccccccccccccccccc";
  TeamMemberModel.seed({
    _id: foreignMemberId,
    owner: OTHER_OWNER_ID,
    name: "Private member",
    email: "private@example.com",
    role: "Member",
    createdAt: new Date(),
  });

  assert.deepEqual(await (await fetch(baseUrl)).json(), []);
  const updateResponse = await sendJson(
    `${baseUrl}/${foreignMemberId}`,
    "PATCH",
    { role: "Owner" }
  );
  const deleteResponse = await fetch(`${baseUrl}/${foreignMemberId}`, {
    method: "DELETE",
  });

  assert.equal(updateResponse.status, 404);
  assert.equal(deleteResponse.status, 404);
  assert.equal(TeamMemberModel.all()[0].name, "Private member");
});

test("creates members with normalized fields and timestamps", async () => {
  const response = await createMember({
    name: "  Alex Morgan  ",
    email: "  Alex@Example.com ",
    role: "  Workspace member  ",
  });
  const member = await response.json();

  assert.equal(response.status, 201);
  assert.equal(member.name, "Alex Morgan");
  assert.equal(member.email, "alex@example.com");
  assert.equal(member.role, "Workspace member");
  assert.ok(member._id);
  assert.ok(member.createdAt);
  assert.ok(member.updatedAt);
});

test("rejects malformed, incomplete, unknown, and invalid member data", async () => {
  const missingBody = await fetch(baseUrl, { method: "POST" });
  assert.equal(missingBody.status, 400);
  assert.deepEqual(await missingBody.json(), {
    message: "Invalid request body",
  });

  for (const body of [null, [], "not an object"]) {
    const response = await sendJson(baseUrl, "POST", body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      message: "Invalid request body",
    });
  }

  const invalidCases = [
    {
      body: { name: "Alex", email: "alex@example.com" },
      message: "Name, email, and role are required",
    },
    {
      body: { name: " ", email: "alex@example.com", role: "Member" },
      message: "Member name is required",
    },
    {
      body: {
        name: "x".repeat(101),
        email: "alex@example.com",
        role: "Member",
      },
      message: "Member name cannot exceed 100 characters",
    },
    {
      body: { name: "Alex", email: "bad-email", role: "Member" },
      message: "Invalid email address",
    },
    {
      body: {
        name: "Alex",
        email: `${"x".repeat(249)}@a.com`,
        role: "Member",
      },
      message: "Invalid email address",
    },
    {
      body: { name: "Alex", email: "alex@example.com", role: " " },
      message: "Member role is required",
    },
    {
      body: {
        name: "Alex",
        email: "alex@example.com",
        role: "x".repeat(51),
      },
      message: "Member role cannot exceed 50 characters",
    },
    {
      body: {
        name: "Alex",
        email: "alex@example.com",
        role: "Member",
        extra: true,
      },
      message: "Invalid request body",
    },
    {
      body: { name: 123, email: "alex@example.com", role: "Member" },
      message: "Member name is required",
    },
    {
      body: { name: "Alex", email: 123, role: "Member" },
      message: "Member email is required",
    },
    {
      body: { name: "Alex", email: "alex@example.com", role: 123 },
      message: "Member role is required",
    },
  ];

  for (const { body, message } of invalidCases) {
    const response = await sendJson(baseUrl, "POST", body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message });
  }

  assert.equal(TeamMemberModel.all().length, 0);
});

test("rejects duplicate emails without regard to case", async () => {
  assert.equal((await createMember()).status, 201);

  const response = await createMember({ email: "ALEX@EXAMPLE.COM" });

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    message: "Email already exists",
  });
  assert.equal(TeamMemberModel.all().length, 1);
});

test("partially updates a member", async () => {
  const createdMember = await (await createMember()).json();

  const response = await sendJson(
    `${baseUrl}/${createdMember._id}`,
    "PATCH",
    { name: "  Alex Updated  ", role: "Owner" }
  );
  const updatedMember = await response.json();

  assert.equal(response.status, 200);
  assert.equal(updatedMember.name, "Alex Updated");
  assert.equal(updatedMember.email, "alex@example.com");
  assert.equal(updatedMember.role, "Owner");
});

test("rejects invalid updates and duplicate email changes", async () => {
  const firstMember = await (await createMember()).json();
  const secondMember = await (
    await createMember({
      name: "Jamie Lee",
      email: "jamie@example.com",
    })
  ).json();

  const invalidCases = [
    { body: {}, message: "Invalid request body" },
    { body: { extra: "not allowed" }, message: "Invalid request body" },
    { body: { email: "invalid" }, message: "Invalid email address" },
    { body: { role: " " }, message: "Member role is required" },
  ];
  for (const { body, message } of invalidCases) {
    const response = await sendJson(
      `${baseUrl}/${firstMember._id}`,
      "PATCH",
      body
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message });
  }

  const duplicateResponse = await sendJson(
    `${baseUrl}/${secondMember._id}`,
    "PATCH",
    { email: "ALEX@example.com" }
  );
  assert.equal(duplicateResponse.status, 409);
  assert.deepEqual(await duplicateResponse.json(), {
    message: "Email already exists",
  });

  assert.equal(TeamMemberModel.all()[0].name, "Alex Morgan");
  assert.equal(TeamMemberModel.all()[1].email, "jamie@example.com");
});

test("returns not found and rejects malformed IDs for updates and deletes", async () => {
  const missingId = "000000000000000000000099";
  const updateResponse = await sendJson(
    `${baseUrl}/${missingId}`,
    "PATCH",
    { role: "Owner" }
  );
  assert.equal(updateResponse.status, 404);
  assert.deepEqual(await updateResponse.json(), {
    message: "Team member not found",
  });

  const deleteResponse = await fetch(`${baseUrl}/${missingId}`, {
    method: "DELETE",
  });
  assert.equal(deleteResponse.status, 404);

  for (const method of ["PATCH", "DELETE"]) {
    const response =
      method === "PATCH"
        ? await sendJson(`${baseUrl}/bad-id`, method, { role: "Owner" })
        : await fetch(`${baseUrl}/bad-id`, { method });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      message: "Invalid team member ID",
    });
  }
});

test("deletes an existing member", async () => {
  const createdMember = await (await createMember()).json();

  const response = await fetch(`${baseUrl}/${createdMember._id}`, {
    method: "DELETE",
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    message: "Team member deleted successfully",
    member: createdMember,
  });
  assert.deepEqual(await (await fetch(baseUrl)).json(), []);
});

test("prevents deleting a member assigned to tasks", async () => {
  const createdMember = await (await createMember()).json();
  TaskModel.assignTaskTo(createdMember._id);

  const response = await fetch(`${baseUrl}/${createdMember._id}`, {
    method: "DELETE",
  });

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    message:
      "Cannot delete team member while tasks are assigned. Reassign or unassign tasks first.",
  });
  const members = await (await fetch(baseUrl)).json();
  assert.equal(members.length, 1);
  assert.equal(members[0]._id, createdMember._id);
});

test("maps Mongoose validation errors and reports unexpected failures", async () => {
  const validationError = new Error("Invalid");
  validationError.name = "ValidationError";
  TeamMemberModel.failNextCreate(validationError);

  const validationResponse = await createMember();
  assert.equal(validationResponse.status, 400);
  assert.deepEqual(await validationResponse.json(), {
    message: "Invalid team member data",
  });

  TeamMemberModel.failNextUpdate(new Error("Database unavailable"));
  const member = await (await createMember()).json();
  const failedUpdateResponse = await sendJson(
    `${baseUrl}/${member._id}`,
    "PATCH",
    { role: "Owner" }
  );
  assert.equal(failedUpdateResponse.status, 500);
  assert.deepEqual(await failedUpdateResponse.json(), {
    message: "Failed to update team member",
  });
});

test("TeamMember schema validates required fields and normalizes email", async () => {
  const invalidMember = new TeamMember({
    name: " ",
    email: "not-an-email",
    role: "",
  });
  await assert.rejects(invalidMember.validate(), (validationError) => {
    assert.ok(validationError.errors.owner);
    assert.ok(validationError.errors.name);
    assert.ok(validationError.errors.email);
    assert.ok(validationError.errors.role);
    return true;
  });

  const validMember = new TeamMember({
    owner: TEST_OWNER_ID,
    name: " Alex Morgan ",
    email: " Alex@Example.com ",
    role: " Member ",
  });
  assert.equal(validMember.name, "Alex Morgan");
  assert.equal(validMember.email, "alex@example.com");
  assert.equal(validMember.role, "Member");
  assert.equal(validMember.createdAt, undefined);
  assert.equal(TeamMember.schema.options.timestamps, true);
  assert.equal(TeamMember.schema.path("owner").options.required, true);
  assert.equal(
    TeamMember.schema
      .indexes()
      .some(
        ([keys, options]) =>
          keys.owner === 1 && keys.email === 1 && options.unique === true
      ),
    true
  );
});
