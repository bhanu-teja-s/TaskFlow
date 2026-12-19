const express = require("express");
const TeamMember = require("../models/TeamMember");
const Task = require("../models/Task");

const editableMemberFields = new Set(["name", "email", "role"]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRequestBody(body) {
  return body !== null && typeof body === "object" && !Array.isArray(body);
}

function validateMemberBody(body, partial = false) {
  if (!isRequestBody(body)) {
    return { error: "Invalid request body" };
  }

  const fields = Object.keys(body);
  if (
    fields.length === 0 ||
    fields.some((field) => !editableMemberFields.has(field))
  ) {
    return { error: "Invalid request body" };
  }

  if (
    !partial &&
    ["name", "email", "role"].some(
      (field) => !Object.prototype.hasOwnProperty.call(body, field)
    )
  ) {
    return { error: "Name, email, and role are required" };
  }

  const member = {};

  if (Object.prototype.hasOwnProperty.call(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return { error: "Member name is required" };
    }

    const name = body.name.trim();
    if (name.length > 100) {
      return { error: "Member name cannot exceed 100 characters" };
    }
    member.name = name;
  }

  if (Object.prototype.hasOwnProperty.call(body, "email")) {
    if (typeof body.email !== "string" || !body.email.trim()) {
      return { error: "Member email is required" };
    }

    const email = body.email.trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) {
      return { error: "Invalid email address" };
    }
    member.email = email;
  }

  if (Object.prototype.hasOwnProperty.call(body, "role")) {
    if (typeof body.role !== "string" || !body.role.trim()) {
      return { error: "Member role is required" };
    }

    const role = body.role.trim();
    if (role.length > 50) {
      return { error: "Member role cannot exceed 50 characters" };
    }
    member.role = role;
  }

  return { member };
}

function logRouteError(operation, error) {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(`${operation} failed (${errorType})`);
}

function handleWriteError(res, error, operation) {
  if (error.code === 11000) {
    return res.status(409).json({ message: "Email already exists" });
  }

  if (error.name === "ValidationError") {
    return res.status(400).json({ message: "Invalid team member data" });
  }

  logRouteError(operation, error);
  return res.status(500).json({ message: `Failed to ${operation}` });
}

function createTeamMemberRouter(
  TeamMemberModel = TeamMember,
  TaskModel = Task
) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const members = await TeamMemberModel.find({
        owner: req.auth.userId,
      }).sort({ createdAt: -1 });
      return res.status(200).json(members);
    } catch (error) {
      logRouteError("Fetching team members", error);
      return res.status(500).json({
        message: "Failed to fetch team members",
      });
    }
  });

  router.post("/", async (req, res) => {
    const { member, error } = validateMemberBody(req.body);
    if (error) {
      return res.status(400).json({ message: error });
    }

    try {
      const createdMember = await TeamMemberModel.create({
        ...member,
        owner: req.auth.userId,
      });
      return res.status(201).json(createdMember);
    } catch (writeError) {
      return handleWriteError(res, writeError, "create team member");
    }
  });

  router.patch("/:id", async (req, res) => {
    const { member, error } = validateMemberBody(req.body, true);
    if (error) {
      return res.status(400).json({ message: error });
    }

    try {
      const updatedMember = await TeamMemberModel.findOneAndUpdate(
        { _id: req.params.id, owner: req.auth.userId },
        member,
        { new: true, runValidators: true }
      );
      if (!updatedMember) {
        return res.status(404).json({ message: "Team member not found" });
      }

      return res.status(200).json(updatedMember);
    } catch (updateError) {
      if (updateError.name === "CastError") {
        return res.status(400).json({ message: "Invalid team member ID" });
      }
      return handleWriteError(res, updateError, "update team member");
    }
  });

  router.delete("/:id", async (req, res) => {
    try {
      const assignedTask = await TaskModel.exists({
        assignee: req.params.id,
        owner: req.auth.userId,
      });
      if (assignedTask) {
        return res.status(409).json({
          message:
            "Cannot delete team member while tasks are assigned. Reassign or unassign tasks first.",
        });
      }

      const deletedMember = await TeamMemberModel.findOneAndDelete({
        _id: req.params.id,
        owner: req.auth.userId,
      });
      if (!deletedMember) {
        return res.status(404).json({ message: "Team member not found" });
      }

      return res.status(200).json({
        message: "Team member deleted successfully",
        member: deletedMember,
      });
    } catch (error) {
      if (error.name === "CastError") {
        return res.status(400).json({ message: "Invalid team member ID" });
      }

      logRouteError("Deleting team member", error);
      return res.status(500).json({
        message: "Failed to delete team member",
      });
    }
  });

  return router;
}

const router = createTeamMemberRouter();
router.createTeamMemberRouter = createTeamMemberRouter;

module.exports = router;
