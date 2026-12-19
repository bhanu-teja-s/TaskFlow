const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const test = require("node:test");
const Task = require("../models/Task");
const Activity = require("../models/Activity");
const taskRoutes = require("../routes/taskRoutes");
const activityRoutes = require("../routes/activityRoutes");

const { createTaskRouter } = taskRoutes;
const { createActivityRouter } = activityRoutes;

const TEST_OWNER_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_OWNER_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";

function matchesFilter(document, filter = {}) {
  return Object.entries(filter).every(
    ([field, value]) => String(document[field]) === String(value)
  );
}

function createMemoryModels() {
  let tasks = [];
  let activities = [];
  let nextTaskId = 1;
  let nextActivityId = 1;
  let teamMembers = [];
  let nextTaskCreateError = null;
  let nextActivityCreateError = null;
  let nextActivityFindError = null;

  const session = {
    async withTransaction(operation) {
      const snapshot = {
        tasks: tasks.map((task) => ({ ...task })),
        activities: activities.map((activity) => ({ ...activity })),
        nextTaskId,
        nextActivityId,
      };

      try {
        return await operation();
      } catch (error) {
        tasks = snapshot.tasks;
        activities = snapshot.activities;
        nextTaskId = snapshot.nextTaskId;
        nextActivityId = snapshot.nextActivityId;
        throw error;
      }
    },
    async endSession() {},
  };

  const TaskModel = {
    db: {
      async startSession() {
        return session;
      },
    },
    seed(task) {
      tasks.push({ owner: TEST_OWNER_ID, ...task });
    },
    find(filter) {
      const results = tasks.filter((task) => matchesFilter(task, filter));
      return {
        sort: async () =>
          [...results].sort(
            (left, right) => right.createdAt - left.createdAt
          ),
      };
    },
    async create(data) {
      if (nextTaskCreateError) {
        const error = nextTaskCreateError;
        nextTaskCreateError = null;
        throw error;
      }

      const inputTasks = Array.isArray(data) ? data : [data];
      const createdTasks = inputTasks.map((taskData) => {
        const task = {
          _id: String(nextTaskId++).padStart(24, "0"),
          owner: taskData.owner,
          title: taskData.title,
          description: taskData.description || "",
          project: taskData.project || "TaskFlow App",
          priority: taskData.priority || "Medium",
          status: taskData.status || "Pending",
          dueDate: taskData.dueDate || null,
          assignee: taskData.assignee || null,
          createdAt: new Date(),
        };
        tasks.push(task);
        return task;
      });

      return Array.isArray(data) ? createdTasks : createdTasks[0];
    },
    async findOne(filter) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        const error = new Error("Invalid task ID");
        error.name = "CastError";
        throw error;
      }

      return tasks.find((task) => matchesFilter(task, filter)) || null;
    },
    async findOneAndUpdate(filter, updates, options) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        const error = new Error("Invalid task ID");
        error.name = "CastError";
        throw error;
      }

      if (!options || options.runValidators !== true) {
        throw new Error("Update validators were not enabled");
      }

      const task = tasks.find((item) => matchesFilter(item, filter));
      if (!task) {
        return null;
      }

      Object.assign(task, updates);
      return task;
    },
    async findOneAndDelete(filter) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        const error = new Error("Invalid task ID");
        error.name = "CastError";
        throw error;
      }

      const index = tasks.findIndex((item) => matchesFilter(item, filter));
      if (index === -1) {
        return null;
      }

      return tasks.splice(index, 1)[0];
    },
    all() {
      return tasks;
    },
    failNextCreateWithValidationError() {
      nextTaskCreateError = new Error("Validation failed");
      nextTaskCreateError.name = "ValidationError";
    },
  };

  const ActivityModel = {
    seed(activity) {
      activities.push({ owner: TEST_OWNER_ID, ...activity });
    },
    find(filter) {
      if (nextActivityFindError) {
        const error = nextActivityFindError;
        nextActivityFindError = null;
        throw error;
      }

      let result = activities.filter((activity) =>
        matchesFilter(activity, filter)
      );
      return {
        sort(sortOptions) {
          const [field] = Object.keys(sortOptions);
          const direction = sortOptions[field];
          result.sort(
            (left, right) =>
              (new Date(left[field]) - new Date(right[field])) * direction
          );
          return this;
        },
        async limit(count) {
          return result.slice(0, count);
        },
      };
    },
    async create(data) {
      if (nextActivityCreateError) {
        const error = nextActivityCreateError;
        nextActivityCreateError = null;
        throw error;
      }

      const inputActivities = Array.isArray(data) ? data : [data];
      const createdActivities = inputActivities.map((activityData) => ({
        ...activityData,
        _id: String(nextActivityId++).padStart(24, "0"),
        createdAt: new Date(),
      }));
      activities.push(...createdActivities);

      return Array.isArray(data) ? createdActivities : createdActivities[0];
    },
    all() {
      return activities;
    },
    failNextCreate() {
      nextActivityCreateError = new Error("Activity write failed");
    },
    failNextFind() {
      nextActivityFindError = new Error("Activity query failed");
    },
  };

  const TeamMemberModel = {
    seed(member) {
      teamMembers.push({ owner: TEST_OWNER_ID, ...member });
    },
    async findOne(filter) {
      if (!/^[a-f\d]{24}$/i.test(filter._id)) {
        const error = new Error("Invalid team member ID");
        error.name = "CastError";
        throw error;
      }

      return teamMembers.find((member) =>
        matchesFilter(member, filter)
      ) || null;
    },
  };

  return {
    TaskModel,
    ActivityModel,
    TeamMemberModel,
    reset() {
      tasks = [];
      activities = [];
      teamMembers = [];
      nextTaskId = 1;
      nextActivityId = 1;
      nextTaskCreateError = null;
      nextActivityCreateError = null;
      nextActivityFindError = null;
    },
  };
}

const models = createMemoryModels();
const { TaskModel, ActivityModel, TeamMemberModel } = models;
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.auth = { userId: TEST_OWNER_ID };
  next();
});
app.use(
  "/api/tasks",
  createTaskRouter(TaskModel, ActivityModel, TeamMemberModel)
);
app.use("/api/activities", createActivityRouter(ActivityModel));
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      message: "Invalid request body",
    });
  }

  next(error);
});

let server;
let baseUrl;
let activityUrl;

test.before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const serverUrl = `http://127.0.0.1:${server.address().port}`;
  baseUrl = `${serverUrl}/api/tasks`;
  activityUrl = `${serverUrl}/api/activities`;
});

test.beforeEach(() => {
  models.reset();
});

test.after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("lists tasks", async () => {
  TaskModel.seed({
    _id: "seed-1",
    title: "Existing task",
    createdAt: new Date(),
  });
  TaskModel.seed({
    _id: "foreign-task",
    owner: OTHER_OWNER_ID,
    title: "Another user's task",
    createdAt: new Date(),
  });

  const response = await fetch(baseUrl);

  assert.equal(response.status, 200);
  const tasks = await response.json();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]._id, "seed-1");
  assert.equal(tasks[0].title, "Existing task");
  assert.equal(tasks.length, 1);
});

test("lists the five most recent activities", async () => {
  for (let index = 0; index < 7; index += 1) {
    ActivityModel.seed({
      _id: String(index),
      type: "task_created",
      taskTitle: `Task ${index}`,
      createdAt: new Date(2026, 0, index + 1),
    });
  }
  ActivityModel.seed({
    _id: "foreign-activity",
    owner: OTHER_OWNER_ID,
    type: "task_created",
    taskTitle: "Another user's activity",
    createdAt: new Date(2026, 0, 20),
  });

  const response = await fetch(activityUrl);
  const activities = await response.json();

  assert.equal(response.status, 200);
  assert.equal(activities.length, 5);
  assert.equal(activities[0].taskTitle, "Task 6");
  assert.equal(activities[4].taskTitle, "Task 2");
});

test("cannot read, update, or delete another user's tasks or activities", async () => {
  const foreignTaskId = "cccccccccccccccccccccccc";
  TaskModel.seed({
    _id: foreignTaskId,
    owner: OTHER_OWNER_ID,
    title: "Private task",
    createdAt: new Date(),
  });
  ActivityModel.seed({
    _id: "foreign-event",
    owner: OTHER_OWNER_ID,
    type: "task_created",
    taskTitle: "Private event",
    createdAt: new Date(),
  });

  assert.deepEqual(await (await fetch(baseUrl)).json(), []);
  assert.deepEqual(await (await fetch(activityUrl)).json(), []);

  const updateResponse = await fetch(`${baseUrl}/${foreignTaskId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Attempted takeover" }),
  });
  const deleteResponse = await fetch(`${baseUrl}/${foreignTaskId}`, {
    method: "DELETE",
  });

  assert.equal(updateResponse.status, 404);
  assert.equal(deleteResponse.status, 404);
  assert.equal(TaskModel.all()[0].title, "Private task");
});

test("reports activity fetch failures", async () => {
  ActivityModel.failNextFind();

  const response = await fetch(activityUrl);

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    message: "Failed to fetch recent activity",
  });
});

test("creates a valid task and records its activity", async () => {
  const response = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "  Add API tests  " }),
  });
  const createdTask = await response.json();

  assert.equal(response.status, 201);
  assert.equal(createdTask.title, "Add API tests");
  assert.equal(createdTask.status, "Pending");

  const activityResponse = await fetch(activityUrl);
  const activities = await activityResponse.json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
  assert.equal(activities[0].taskId, createdTask._id);
  assert.equal(activities[0].taskTitle, createdTask.title);
  assert.ok(activities[0].createdAt);
});

test("assigns, reassigns, and unassigns a task", async () => {
  const firstMemberId = "000000000000000000000011";
  const secondMemberId = "000000000000000000000012";
  TeamMemberModel.seed({ _id: firstMemberId, name: "Alex Morgan" });
  TeamMemberModel.seed({ _id: secondMemberId, name: "Jamie Lee" });

  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Assigned task",
      assignee: firstMemberId,
    }),
  });
  const createdTask = await createResponse.json();
  assert.equal(createResponse.status, 201);
  assert.equal(createdTask.assignee, firstMemberId);

  const reassignResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignee: secondMemberId }),
  });
  assert.equal(reassignResponse.status, 200);
  assert.equal((await reassignResponse.json()).assignee, secondMemberId);

  const unassignResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignee: null }),
  });
  assert.equal(unassignResponse.status, 200);
  assert.equal((await unassignResponse.json()).assignee, null);

  const clearWithEmptyValueResponse = await fetch(
    `${baseUrl}/${createdTask._id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignee: "" }),
    }
  );
  assert.equal(clearWithEmptyValueResponse.status, 200);
  assert.equal((await clearWithEmptyValueResponse.json()).assignee, null);

  const activities = await (await fetch(activityUrl)).json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
});

test("rejects malformed or nonexistent assignee IDs on create and update", async () => {
  const malformedCreateResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Invalid assignment",
      assignee: "not-an-object-id",
    }),
  });
  assert.equal(malformedCreateResponse.status, 400);
  assert.deepEqual(await malformedCreateResponse.json(), {
    message: "Invalid team member ID",
  });

  const missingMemberId = "000000000000000000000099";
  const missingCreateResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Missing member",
      assignee: missingMemberId,
    }),
  });
  assert.equal(missingCreateResponse.status, 404);
  assert.deepEqual(await missingCreateResponse.json(), {
    message: "Team member not found",
  });

  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Update assignment" }),
  });
  const task = await createResponse.json();

  const malformedUpdateResponse = await fetch(`${baseUrl}/${task._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignee: "invalid-id" }),
  });
  assert.equal(malformedUpdateResponse.status, 400);
  assert.deepEqual(await malformedUpdateResponse.json(), {
    message: "Invalid team member ID",
  });

  const missingUpdateResponse = await fetch(`${baseUrl}/${task._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignee: missingMemberId }),
  });
  assert.equal(missingUpdateResponse.status, 404);
  assert.deepEqual(await missingUpdateResponse.json(), {
    message: "Team member not found",
  });

  assert.equal((await (await fetch(baseUrl)).json())[0].assignee, null);
});

test("cannot assign a task to another owner's team member", async () => {
  const foreignMemberId = "dddddddddddddddddddddddd";
  TeamMemberModel.seed({
    _id: foreignMemberId,
    owner: OTHER_OWNER_ID,
    name: "Foreign member",
  });

  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Cross-owner assignment",
      assignee: foreignMemberId,
    }),
  });
  assert.equal(createResponse.status, 404);
  assert.deepEqual(await createResponse.json(), {
    message: "Team member not found",
  });

  const ownTaskResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Own task" }),
  });
  const ownTask = await ownTaskResponse.json();
  const updateResponse = await fetch(`${baseUrl}/${ownTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignee: foreignMemberId }),
  });

  assert.equal(updateResponse.status, 404);
  assert.equal(TaskModel.all().length, 1);
  assert.equal(TaskModel.all()[0].assignee, null);
});

test("Task model supports an optional TeamMember reference", async () => {
  const unassignedTask = new Task({
    owner: TEST_OWNER_ID,
    title: "An unassigned task",
  });
  await unassignedTask.validate();
  assert.equal(unassignedTask.assignee, null);
  assert.equal(Task.schema.path("owner").options.required, true);
  assert.equal(Task.schema.path("assignee").options.ref, "TeamMember");

  const assignedTask = new Task({
    owner: TEST_OWNER_ID,
    title: "An assigned task",
    assignee: "000000000000000000000011",
  });
  await assignedTask.validate();
  assert.equal(assignedTask.assignee.toString(), "000000000000000000000011");
});

test("Activity schema requires an owning user", async () => {
  const activity = new Activity({
    type: "task_created",
    taskId: "000000000000000000000001",
    taskTitle: "Owned activity",
  });
  await assert.rejects(activity.validate(), (validationError) => {
    assert.ok(validationError.errors.owner);
    return true;
  });
});

test("rolls back task creation when activity persistence fails", async () => {
  ActivityModel.failNextCreate();

  const response = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Must roll back" }),
  });

  assert.equal(response.status, 500);
  assert.deepEqual(await (await fetch(baseUrl)).json(), []);
  assert.deepEqual(await (await fetch(activityUrl)).json(), []);
});

test("rejects a blank task title", async () => {
  const response = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "   " }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    message: "Task title is required",
  });
});

test("rejects non-string task titles", async () => {
  for (const title of [42, null, { value: "not a title" }]) {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      message: "Task title is required",
    });
  }
});

test("enforces task title and description length limits", async () => {
  for (const title of ["ab", "x".repeat(101)]) {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      message: "Task title must be between 3 and 100 characters",
    });
  }

  for (const title of ["abc", "x".repeat(100)]) {
    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });

    assert.equal(response.status, 201);
  }

  const tooLongDescription = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Valid title",
      description: "x".repeat(501),
    }),
  });
  assert.equal(tooLongDescription.status, 400);
  assert.deepEqual(await tooLongDescription.json(), {
    message: "Description cannot exceed 500 characters",
  });

  const nonStringDescription = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Valid title", description: 123 }),
  });
  assert.equal(nonStringDescription.status, 400);
  assert.deepEqual(await nonStringDescription.json(), {
    message: "Description must be a string",
  });

  const maximumDescription = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Valid title",
      description: "x".repeat(500),
    }),
  });
  assert.equal(maximumDescription.status, 201);
  assert.equal((await maximumDescription.json()).description.length, 500);
});

test("rejects invalid create and update request bodies", async () => {
  const missingCreateBody = await fetch(baseUrl, { method: "POST" });
  assert.equal(missingCreateBody.status, 400);
  assert.deepEqual(await missingCreateBody.json(), {
    message: "Invalid request body",
  });

  for (const body of [null, [], "not an object"]) {
    const createResponse = await fetch(baseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(createResponse.status, 400);
    assert.deepEqual(await createResponse.json(), {
      message: "Invalid request body",
    });

    const updateResponse = await fetch(`${baseUrl}/not-an-object-id`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(updateResponse.status, 400);
    assert.deepEqual(await updateResponse.json(), {
      message: "Invalid request body",
    });
  }

  const missingUpdateBody = await fetch(`${baseUrl}/not-an-object-id`, {
    method: "PATCH",
  });
  assert.equal(missingUpdateBody.status, 400);
  assert.deepEqual(await missingUpdateBody.json(), {
    message: "Invalid request body",
  });
});

test("maps Mongoose validation errors to HTTP 400", async () => {
  TaskModel.failNextCreateWithValidationError();

  const response = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Valid title" }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    message: "Invalid task data",
  });
});

test("records changed task statuses only once", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Update me" }),
  });
  const createdTask = await createResponse.json();

  const updateResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed" }),
  });

  assert.equal(updateResponse.status, 200);
  assert.equal((await updateResponse.json()).status, "Completed");

  const sameStatusResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed" }),
  });
  assert.equal(sameStatusResponse.status, 200);

  const activities = await (await fetch(activityUrl)).json();
  const statusActivities = activities.filter(
    (activity) => activity.type === "task_status_changed"
  );
  assert.equal(statusActivities.length, 1);
  assert.equal(statusActivities[0].taskTitle, createdTask.title);
  assert.equal(statusActivities[0].fromStatus, "Pending");
  assert.equal(statusActivities[0].toStatus, "Completed");

  const invalidResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Unknown" }),
  });

  assert.equal(invalidResponse.status, 400);
  assert.deepEqual(await invalidResponse.json(), {
    message: "Invalid task status",
  });
});

test("updates all editable task fields and records a status change", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Original task",
      description: "Original description",
      project: "Original project",
      priority: "Low",
      dueDate: "2025-01-15",
    }),
  });
  const createdTask = await createResponse.json();

  const response = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "  Updated task  ",
      description: "Updated description",
      project: "Custom project",
      priority: "High",
      status: "Completed",
      dueDate: "2025-06-20",
    }),
  });
  const updatedTask = await response.json();

  assert.equal(response.status, 200);
  assert.equal(updatedTask.title, "Updated task");
  assert.equal(updatedTask.description, "Updated description");
  assert.equal(updatedTask.project, "Custom project");
  assert.equal(updatedTask.priority, "High");
  assert.equal(updatedTask.status, "Completed");
  assert.equal(updatedTask.dueDate, "2025-06-20T00:00:00.000Z");

  const activities = await (await fetch(activityUrl)).json();
  const statusActivity = activities.find(
    (activity) => activity.type === "task_status_changed"
  );
  assert.equal(statusActivity.taskTitle, "Updated task");
  assert.equal(statusActivity.fromStatus, "Pending");
  assert.equal(statusActivity.toStatus, "Completed");
});

test("partially edits tasks, clears optional fields, and skips activity", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Keep remaining fields",
      description: "Description to clear",
      project: "Backend API",
      priority: "High",
      status: "In Progress",
      dueDate: "2025-02-10",
    }),
  });
  const createdTask = await createResponse.json();

  const response = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      description: null,
      dueDate: "",
      title: "  Renamed task  ",
    }),
  });
  const updatedTask = await response.json();

  assert.equal(response.status, 200);
  assert.equal(updatedTask.title, "Renamed task");
  assert.equal(updatedTask.description, "");
  assert.equal(updatedTask.project, "Backend API");
  assert.equal(updatedTask.priority, "High");
  assert.equal(updatedTask.status, "In Progress");
  assert.equal(updatedTask.dueDate, null);

  const activities = await (await fetch(activityUrl)).json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
});

test("rejects invalid editable fields without persisting changes", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Unchanged task" }),
  });
  const createdTask = await createResponse.json();

  const invalidUpdates = [
    { body: { title: "   " }, message: "Task title is required" },
    {
      body: { title: "ab" },
      message: "Task title must be between 3 and 100 characters",
    },
    {
      body: { title: "x".repeat(101) },
      message: "Task title must be between 3 and 100 characters",
    },
    {
      body: { description: 123 },
      message: "Description must be a string",
    },
    {
      body: { description: "x".repeat(501) },
      message: "Description cannot exceed 500 characters",
    },
    { body: { project: null }, message: "Invalid task data" },
    { body: { priority: "Urgent" }, message: "Invalid task data" },
    { body: { status: "Blocked" }, message: "Invalid task status" },
    { body: { dueDate: "not-a-date" }, message: "Invalid task data" },
    { body: { dueDate: "2025-02-30" }, message: "Invalid task data" },
    { body: { dueDate: 123 }, message: "Invalid task data" },
    { body: { unknownField: "not allowed" }, message: "Invalid request body" },
    { body: {}, message: "Invalid request body" },
  ];

  for (const { body, message } of invalidUpdates) {
    const response = await fetch(`${baseUrl}/${createdTask._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message });
  }

  const tasks = await (await fetch(baseUrl)).json();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Unchanged task");
});

test("rejects edits for missing tasks", async () => {
  const response = await fetch(
    `${baseUrl}/000000000000000000000099`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated title" }),
    }
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    message: "Task not found",
  });
});

test("rolls back task edits when status activity persistence fails", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Keep original task",
      description: "Keep original description",
    }),
  });
  const createdTask = await createResponse.json();
  ActivityModel.failNextCreate();

  const response = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Changed task",
      description: "Changed description",
      status: "Completed",
    }),
  });

  assert.equal(response.status, 500);
  const tasks = await (await fetch(baseUrl)).json();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Keep original task");
  assert.equal(tasks[0].description, "Keep original description");
  assert.equal(tasks[0].status, "Pending");

  const activities = await (await fetch(activityUrl)).json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
});

test("rejects malformed PATCH task IDs", async () => {
  const response = await fetch(`${baseUrl}/not-an-object-id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed" }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    message: "Invalid task ID",
  });
});

test("rolls back status changes when activity persistence fails", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Keep pending" }),
  });
  const createdTask = await createResponse.json();
  ActivityModel.failNextCreate();

  const updateResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Completed" }),
  });

  assert.equal(updateResponse.status, 500);
  const tasks = await (await fetch(baseUrl)).json();
  assert.equal(tasks[0].status, "Pending");
  const activities = await (await fetch(activityUrl)).json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
});

test("updates a task status through PUT and records its transition", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Update with PUT" }),
  });
  const createdTask = await createResponse.json();

  const response = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "In Progress" }),
  });
  const updatedTask = await response.json();

  assert.equal(response.status, 200);
  assert.equal(updatedTask.status, "In Progress");
  const activities = await (await fetch(activityUrl)).json();
  const statusActivity = activities.find(
    (activity) => activity.type === "task_status_changed"
  );
  assert.equal(statusActivity.fromStatus, "Pending");
  assert.equal(statusActivity.toStatus, "In Progress");
});

test("deletes a task and records its title", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Delete me" }),
  });
  const createdTask = await createResponse.json();

  const deleteResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "DELETE",
  });

  assert.equal(deleteResponse.status, 200);
  assert.equal(
    (await deleteResponse.json()).message,
    "Task deleted successfully"
  );

  const listResponse = await fetch(baseUrl);
  assert.deepEqual(await listResponse.json(), []);
  const activities = await (await fetch(activityUrl)).json();
  const deletedActivity = activities.find(
    (activity) => activity.type === "task_deleted"
  );
  assert.equal(deletedActivity.taskId, createdTask._id);
  assert.equal(deletedActivity.taskTitle, createdTask.title);
  assert.ok(deletedActivity.createdAt);
});

test("rolls back deletion when activity persistence fails", async () => {
  const createResponse = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Do not delete" }),
  });
  const createdTask = await createResponse.json();
  ActivityModel.failNextCreate();

  const deleteResponse = await fetch(`${baseUrl}/${createdTask._id}`, {
    method: "DELETE",
  });

  assert.equal(deleteResponse.status, 500);
  const tasks = await (await fetch(baseUrl)).json();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]._id, createdTask._id);
  const activities = await (await fetch(activityUrl)).json();
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, "task_created");
});
