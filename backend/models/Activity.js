const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["task_created", "task_status_changed", "task_deleted"],
      required: true,
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    taskTitle: {
      type: String,
      required: true,
      trim: true,
    },
    fromStatus: {
      type: String,
      enum: ["Pending", "In Progress", "Completed"],
    },
    toStatus: {
      type: String,
      enum: ["Pending", "In Progress", "Completed"],
    },
  },
  { timestamps: true }
);

activitySchema.index({ createdAt: -1 });
activitySchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model("Activity", activitySchema);
