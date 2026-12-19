const mongoose = require("mongoose");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const teamMemberSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: {
      type: String,
      required: [true, "Member name is required"],
      trim: true,
      minlength: [1, "Member name is required"],
      maxlength: [100, "Member name cannot exceed 100 characters"],
    },
    email: {
      type: String,
      required: [true, "Member email is required"],
      trim: true,
      lowercase: true,
      maxlength: [254, "Member email cannot exceed 254 characters"],
      match: [emailPattern, "Invalid email address"],
    },
    role: {
      type: String,
      required: [true, "Member role is required"],
      trim: true,
      minlength: [1, "Member role is required"],
      maxlength: [50, "Member role cannot exceed 50 characters"],
    },
  },
  { timestamps: true }
);

teamMemberSchema.index(
  { owner: 1, email: 1 },
  { unique: true, name: "owner_1_email_1" }
);
teamMemberSchema.index({ owner: 1, createdAt: -1 });

module.exports = mongoose.model("TeamMember", teamMemberSchema);
