
const express = require("express");
const Task = require("../models/Task");
const Activity = require("../models/Activity");
const TeamMember = require("../models/TeamMember");

function isRequestBody(body) {
  return body !== null && typeof body === "object" && !Array.isArray(body);
}

const taskStatuses = ["Pending", "In Progress", "Completed"];
const taskPriorities = ["Low", "Medium", "High"];
const editableTaskFields = new Set([
  "title",
  "description",
  "project",
  "priority",
  "status",
  "dueDate",
  "assignee",
]);

function parseAssignee(value) {
  if (value === null || value === "") {
    return { valid: true, value: null };
  }

  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    return { valid: false };
  }

  return { valid: true, value };
}

function parseDueDate(value) {
  if (value === "" || value === null) {
    return { valid: true, value: null };
  }

  if (typeof value !== "string") {
    return { valid: false };
  }

  const dateMatch = value.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/
  );
  if (!dateMatch) {
    return { valid: false };
  }

  const [, yearText, monthText, dayText] = dateMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return { valid: false };
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return { valid: false };
  }

  return { valid: true, value: parsedDate };
}

function validateTaskUpdateBody(body) {
  if (!isRequestBody(body)) {
    return { error: "Invalid request body" };
  }

  const fields = Object.keys(body);
  if (
    fields.length === 0 ||
    fields.some((field) => !editableTaskFields.has(field))
  ) {
    return { error: "Invalid request body" };
  }

  const updates = {};

  if (Object.prototype.hasOwnProperty.call(body, "title")) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return { error: "Task title is required" };
    }

    const title = body.title.trim();
    if (title.length < 3 || title.length > 100) {
      return {
        error: "Task title must be between 3 and 100 characters",
      };
    }
    updates.title = title;
  }

  if (Object.prototype.hasOwnProperty.call(body, "description")) {
    if (body.description !== null && typeof body.description !== "string") {
      return { error: "Description must be a string" };
    }
    if (
      typeof body.description === "string" &&
      body.description.length > 500
    ) {
      return { error: "Description cannot exceed 500 characters" };
    }
    updates.description = body.description ?? "";
  }

  if (Object.prototype.hasOwnProperty.call(body, "project")) {
    if (typeof body.project !== "string") {
      return { error: "Invalid task data" };
    }
    updates.project = body.project.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, "priority")) {
    if (!taskPriorities.includes(body.priority)) {
      return { error: "Invalid task data" };
    }
    updates.priority = body.priority;
  }

  if (Object.prototype.hasOwnProperty.call(body, "status")) {
    if (!taskStatuses.includes(body.status)) {
      return { error: "Invalid task status" };
    }
    updates.status = body.status;
  }

  if (Object.prototype.hasOwnProperty.call(body, "dueDate")) {
    const dueDate = parseDueDate(body.dueDate);
    if (!dueDate.valid) {
      return { error: "Invalid task data" };
    }
    updates.dueDate = dueDate.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, "assignee")) {
    const assignee = parseAssignee(body.assignee);
    if (!assignee.valid) {
      return { error: "Invalid team member ID" };
    }
    updates.assignee = assignee.value;
  }

  return { updates };
}

function logRouteError(operation, error) {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(`${operation} failed (${errorType})`);
}

function createTaskRouter(
  TaskModel = Task,
  ActivityModel = Activity,
  TeamMemberModel = TeamMember
) {
  const router = express.Router();

  async function withTransaction(operation) {
    const session = await TaskModel.db.startSession();
    try {
      return await session.withTransaction(() => operation(session));
    } finally {
      await session.endSession();
    }
  }

  // GET all tasks
  router.get("/", async (req, res) => {
    try {
      const tasks = await TaskModel.find({ owner: req.auth.userId }).sort({
        createdAt: -1,
      });
      res.status(200).json(tasks);
    } catch (error) {
      logRouteError("Fetching tasks", error);
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  // CREATE a new task
  router.post("/", async (req, res) => {
    try {
      if (!isRequestBody(req.body)) {
        return res.status(400).json({
          message: "Invalid request body",
        });
      }

      const { title, description, project, priority, status, dueDate } =
        req.body;

      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          message: "Task title is required",
        });
      }

      const trimmedTitle = title.trim();
      if (trimmedTitle.length < 3 || trimmedTitle.length > 100) {
        return res.status(400).json({
          message: "Task title must be between 3 and 100 characters",
        });
      }

      if (
        description !== undefined &&
        description !== null &&
        typeof description !== "string"
      ) {
        return res.status(400).json({
          message: "Description must be a string",
        });
      }

      if (typeof description === "string" && description.length > 500) {
        return res.status(400).json({
          message: "Description cannot exceed 500 characters",
        });
      }

      const assignee = Object.prototype.hasOwnProperty.call(
        req.body,
        "assignee"
      )
        ? parseAssignee(req.body.assignee)
        : { valid: true, value: null };

      if (!assignee.valid) {
        return res.status(400).json({
          message: "Invalid team member ID",
        });
      }

      if (
        assignee.value &&
        !(await TeamMemberModel.findOne({
          _id: assignee.value,
          owner: req.auth.userId,
        }))
      ) {
        return res.status(404).json({
          message: "Team member not found",
        });
      }

      const task = await withTransaction(async (session) => {
        const [createdTask] = await TaskModel.create(
          [
            {
              owner: req.auth.userId,
              title: trimmedTitle,
              description: description ?? "",
              project,
              priority,
              status,
              dueDate: dueDate || null,
              assignee: assignee.value,
            },
          ],
          { session }
        );

        await ActivityModel.create(
          [
            {
              owner: req.auth.userId,
              type: "task_created",
              taskId: createdTask._id,
              taskTitle: createdTask.title,
            },
          ],
          { session }
        );

        return createdTask;
      });

      res.status(201).json(task);
    } catch (error) {
      if (error.name === "ValidationError") {
        return res.status(400).json({
          message: "Invalid task data",
        });
      }

      logRouteError("Creating task and activity", error);
      res.status(500).json({
        message: "Failed to create task and activity",
      });
    }
  });

  async function persistTaskUpdate(req, res, updates) {
    try {
      const task = await withTransaction(async (session) => {
        const previousTask = await TaskModel.findOne(
          { _id: req.params.id, owner: req.auth.userId },
          null,
          { session }
        );

        if (!previousTask) {
          return null;
        }

        const previousStatus = previousTask.status;
        const updatedTask = await TaskModel.findOneAndUpdate(
          { _id: req.params.id, owner: req.auth.userId },
          updates,
          { new: true, runValidators: true, session }
        );

        if (
          updatedTask &&
          previousStatus !== updatedTask.status
        ) {
          await ActivityModel.create(
            [
              {
                owner: req.auth.userId,
                type: "task_status_changed",
                taskId: updatedTask._id,
                taskTitle: updatedTask.title,
                fromStatus: previousStatus,
                toStatus: updatedTask.status,
              },
            ],
            { session }
          );
        }

        return updatedTask;
      });

      if (!task) {
        return res.status(404).json({
          message: "Task not found",
        });
      }

      return res.status(200).json(task);
    } catch (error) {
      if (error.name === "CastError") {
        return res.status(400).json({
          message: "Invalid task ID",
        });
      }

      if (error.name === "ValidationError") {
        return res.status(400).json({
          message: "Invalid task data",
        });
      }

      logRouteError("Updating task and activity", error);
      return res.status(500).json({
        message: "Failed to update task and activity",
      });
    }
  }

  async function updateTaskStatus(req, res) {
    if (!isRequestBody(req.body)) {
      return res.status(400).json({
        message: "Invalid request body",
      });
    }

    const { status } = req.body;

    if (!taskStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid task status",
      });
    }

    return persistTaskUpdate(req, res, { status });
  }

  async function updateTaskFields(req, res) {
    const { updates, error } = validateTaskUpdateBody(req.body);
    if (error) {
      return res.status(400).json({
        message: error,
      });
    }

    if (updates.assignee) {
      try {
        const member = await TeamMemberModel.findOne({
          _id: updates.assignee,
          owner: req.auth.userId,
        });
        if (!member) {
          return res.status(404).json({
            message: "Team member not found",
          });
        }
      } catch (memberError) {
        logRouteError("Checking task assignee", memberError);
        return res.status(500).json({
          message: "Failed to validate task assignee",
        });
      }
    }

    return persistTaskUpdate(req, res, updates);
  }

  router.put("/:id", updateTaskStatus);
  router.patch("/:id", updateTaskFields);

  router.delete("/:id", async (req, res) => {
    try {
      const task = await withTransaction(async (session) => {
        const deletedTask = await TaskModel.findOneAndDelete(
          { _id: req.params.id, owner: req.auth.userId },
          { session }
        );

        if (deletedTask) {
          await ActivityModel.create(
            [
              {
                owner: req.auth.userId,
                type: "task_deleted",
                taskId: deletedTask._id,
                taskTitle: deletedTask.title,
              },
            ],
            { session }
          );
        }

        return deletedTask;
      });

      if (!task) {
        return res.status(404).json({
          message: "Task not found",
        });
      }

      res.status(200).json({
        message: "Task deleted successfully",
        task,
      });
    } catch (error) {
      if (error.name === "CastError") {
        return res.status(400).json({
          message: "Invalid task ID",
        });
      }

      logRouteError("Deleting task and activity", error);
      res.status(500).json({
        message: "Failed to delete task and activity",
      });
    }
  });

  return router;
}

const router = createTaskRouter();
router.createTaskRouter = createTaskRouter;

module.exports = router;
