const assert = require("node:assert/strict");
const { once } = require("node:events");
const expressSession = require("express-session");
const test = require("node:test");
const { createApp } = require("../server");

const sessionSecret = "authorization-test-session-secret-32-characters";
const testUserId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const otherUserId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const demoTaskId = "000000000000000000000001";
const otherTaskId = "000000000000000000000002";
const demoMemberId = "000000000000000000000003";
const otherMemberId = "000000000000000000000004";

function createUserModel() {
  let isDemo = false;
  return {
    findById(id) {
      return {
        select: async () =>
          String(id) === testUserId
            ? {
                _id: testUserId,
                name: "Bootstrap Owner",
                email: "owner@example.com",
                isDemo,
              }
            : null,
      };
    },
    setDemo(value) {
      isDemo = value;
    },
  };
}

test("requires a valid session for every protected API group", async (context) => {
  const app = createApp({
    sessionStore: new expressSession.MemoryStore(),
    sessionSecret,
    mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
    allowedOrigins: ["http://localhost:5173"],
    UserModel: createUserModel(),
  });

  const server = app.listen(0, "127.0.0.1");
  context.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const requests = [
    ["GET", "/api/tasks"],
    ["POST", "/api/tasks"],
    ["PATCH", "/api/tasks/000000000000000000000001"],
    ["DELETE", "/api/tasks/000000000000000000000001"],
    ["GET", "/api/activities"],
    ["GET", "/api/team-members"],
    ["POST", "/api/team-members"],
    ["PATCH", "/api/team-members/000000000000000000000001"],
    ["DELETE", "/api/team-members/000000000000000000000001"],
  ];

  for (const [method, path] of requests) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: ["POST", "PATCH"].includes(method) ? "{}" : undefined,
    });
    assert.equal(response.status, 401, `${method} ${path} should be protected`);
    assert.deepEqual(await response.json(), {
      message: "Authentication required",
    });
  }
});

test("allows demo writes while keeping task and team-member access owner-scoped", async (context) => {
  const UserModel = createUserModel();
  UserModel.setDemo(true);
  const tasks = [
    {
      _id: demoTaskId,
      owner: testUserId,
      title: "Demo task",
      status: "Pending",
      createdAt: new Date(),
    },
    {
      _id: otherTaskId,
      owner: otherUserId,
      title: "Private task",
      status: "Pending",
      createdAt: new Date(),
    },
  ];
  const members = [
    { _id: demoMemberId, owner: testUserId, name: "Demo member" },
    { _id: otherMemberId, owner: otherUserId, name: "Private member" },
  ];
  const activities = [];
  let nextTaskId = 5;
  let nextMemberId = 5;
  const matches = (document, filter) =>
    Object.entries(filter).every(
      ([field, value]) => String(document[field]) === String(value)
    );
  const transaction = {
    async withTransaction(operation) {
      return operation(this);
    },
    async endSession() {},
  };
  const TaskModel = {
    db: {
      async startSession() {
        return transaction;
      },
    },
    find(filter) {
      return {
        sort: async () => tasks.filter((task) => matches(task, filter)),
      };
    },
    async findOne(filter) {
      return tasks.find((task) => matches(task, filter)) || null;
    },
    async create(input) {
      const inputs = Array.isArray(input) ? input : [input];
      const created = inputs.map((task) => {
        const record = {
          ...task,
          _id: String(nextTaskId++).padStart(24, "0"),
          status: task.status || "Pending",
          createdAt: new Date(),
        };
        tasks.push(record);
        return record;
      });
      return Array.isArray(input) ? created : created[0];
    },
    async findOneAndUpdate(filter, updates) {
      const task = tasks.find((item) => matches(item, filter));
      if (!task) return null;
      Object.assign(task, updates);
      return task;
    },
    async findOneAndDelete(filter) {
      const index = tasks.findIndex((task) => matches(task, filter));
      return index < 0 ? null : tasks.splice(index, 1)[0];
    },
    async exists() {
      return null;
    },
  };
  const ActivityModel = {
    find(filter) {
      const result = activities.filter((activity) =>
        matches(activity, filter)
      );
      return {
        sort() {
          return {
            limit: async (count) => result.slice(0, count),
          };
        },
      };
    },
    async create(input) {
      const created = Array.isArray(input) ? input : [input];
      activities.push(...created);
      return created;
    },
  };
  const TeamMemberModel = {
    find(filter) {
      return {
        sort: async () => members.filter((member) => matches(member, filter)),
      };
    },
    async create(member) {
      const created = {
        ...member,
        _id: String(nextMemberId++).padStart(24, "0"),
      };
      members.push(created);
      return created;
    },
    async findOneAndUpdate(filter, updates) {
      const member = members.find((item) => matches(item, filter));
      if (!member) return null;
      Object.assign(member, updates);
      return member;
    },
    async findOneAndDelete(filter) {
      const index = members.findIndex((member) => matches(member, filter));
      return index < 0 ? null : members.splice(index, 1)[0];
    },
  };
  const app = createApp({
    UserModel,
    TaskModel,
    ActivityModel,
    TeamMemberModel,
    ownershipReady: true,
    sessionStore: new expressSession.MemoryStore(),
    sessionSecret,
    mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
    allowedOrigins: ["http://localhost:5173"],
  });
  app.get("/test-session", (req, res) => {
    req.session.userId = testUserId;
    req.session.save((error) =>
      error ? res.sendStatus(500) : res.sendStatus(204)
    );
  });

  const server = app.listen(0, "127.0.0.1");
  context.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const sessionResponse = await fetch(`${baseUrl}/test-session`);
  const cookie = sessionResponse.headers.get("set-cookie").split(";")[0];

  const writeOptions = {
    headers: {
      Cookie: cookie,
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
  };
  const ownTasksResponse = await fetch(`${baseUrl}/api/tasks`, {
    headers: { Cookie: cookie },
  });
  assert.equal(ownTasksResponse.status, 200);
  assert.deepEqual(
    (await ownTasksResponse.json()).map((task) => task._id),
    [demoTaskId]
  );

  const statusResponse = await fetch(`${baseUrl}/api/tasks/${demoTaskId}`, {
    ...writeOptions,
    method: "PUT",
    body: JSON.stringify({ status: "In Progress" }),
  });
  assert.equal(statusResponse.status, 200);
  assert.equal((await statusResponse.json()).status, "In Progress");

  const otherTaskResponse = await fetch(`${baseUrl}/api/tasks/${otherTaskId}`, {
    ...writeOptions,
    method: "PUT",
    body: JSON.stringify({ status: "Completed" }),
  });
  assert.equal(otherTaskResponse.status, 404);
  assert.equal(tasks.find((task) => task._id === otherTaskId).status, "Pending");

  const createTaskResponse = await fetch(`${baseUrl}/api/tasks`, {
    ...writeOptions,
    method: "POST",
    body: JSON.stringify({ title: "Created by demo" }),
  });
  assert.equal(createTaskResponse.status, 201);
  const createdTask = await createTaskResponse.json();
  assert.equal(createdTask.owner, testUserId);

  const editTaskResponse = await fetch(
    `${baseUrl}/api/tasks/${createdTask._id}`,
    {
      ...writeOptions,
      method: "PATCH",
      body: JSON.stringify({ title: "Edited by demo" }),
    }
  );
  assert.equal(editTaskResponse.status, 200);
  assert.equal((await editTaskResponse.json()).title, "Edited by demo");

  const deleteTaskResponse = await fetch(
    `${baseUrl}/api/tasks/${createdTask._id}`,
    { ...writeOptions, method: "DELETE" }
  );
  assert.equal(deleteTaskResponse.status, 200);

  const ownMembersResponse = await fetch(`${baseUrl}/api/team-members`, {
    headers: { Cookie: cookie },
  });
  assert.equal(ownMembersResponse.status, 200);
  assert.deepEqual(
    (await ownMembersResponse.json()).map((member) => member._id),
    [demoMemberId]
  );

  const createMemberResponse = await fetch(`${baseUrl}/api/team-members`, {
    ...writeOptions,
    method: "POST",
    body: JSON.stringify({
      name: "Demo member",
      email: "demo-member@example.com",
      role: "Member",
    }),
  });
  assert.equal(createMemberResponse.status, 201);
  const createdMember = await createMemberResponse.json();
  assert.equal(createdMember.owner, testUserId);

  const editMemberResponse = await fetch(
    `${baseUrl}/api/team-members/${createdMember._id}`,
    {
      ...writeOptions,
      method: "PATCH",
      body: JSON.stringify({ role: "Admin" }),
    }
  );
  assert.equal(editMemberResponse.status, 200);
  assert.equal((await editMemberResponse.json()).role, "Admin");

  const otherMemberResponse = await fetch(
    `${baseUrl}/api/team-members/${otherMemberId}`,
    {
      ...writeOptions,
      method: "PATCH",
      body: JSON.stringify({ role: "Compromised" }),
    }
  );
  assert.equal(otherMemberResponse.status, 404);
  assert.equal(
    members.find((member) => member._id === otherMemberId).name,
    "Private member"
  );

  const deleteMemberResponse = await fetch(
    `${baseUrl}/api/team-members/${createdMember._id}`,
    { ...writeOptions, method: "DELETE" }
  );
  assert.equal(deleteMemberResponse.status, 200);

  const crossOriginWrite = await fetch(
    `${baseUrl}/api/tasks/${demoTaskId}`,
    {
      method: "PUT",
      headers: {
        Cookie: cookie,
        Origin: "https://attacker.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "Completed" }),
    }
  );
  assert.equal(crossOriginWrite.status, 403);
  assert.equal(tasks.find((task) => task._id === demoTaskId).status, "In Progress");
});

test("keeps ownership-unready APIs closed while allowing authentication", async (context) => {
  const app = createApp({
    ownershipReady: false,
    sessionStore: new expressSession.MemoryStore(),
    sessionSecret,
    mongoUrl: "mongodb://127.0.0.1:27017/taskflow-test",
    allowedOrigins: ["http://localhost:5173"],
    UserModel: createUserModel(),
  });
  app.get("/test-session", (req, res) => {
    req.session.userId = testUserId;
    req.session.save((error) =>
      error ? res.sendStatus(500) : res.sendStatus(204)
    );
  });

  const server = app.listen(0, "127.0.0.1");
  context.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const loginResponse = await fetch(`${baseUrl}/test-session`);
  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];
  assert.equal(loginResponse.status, 204);

  const dataResponse = await fetch(`${baseUrl}/api/tasks`, {
    headers: { Cookie: cookie },
  });
  assert.equal(dataResponse.status, 503);
  assert.match((await dataResponse.json()).message, /ownership migration/);

  const crossOriginWrite = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "https://attacker.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Blocked cross-site write" }),
  });
  assert.equal(crossOriginWrite.status, 403);

  const sessionResponse = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookie },
  });
  assert.equal(sessionResponse.status, 200);
  assert.equal((await sessionResponse.json()).user.id, testUserId);
});
