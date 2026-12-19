const mongoose = require("mongoose");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: emailPattern,
      unique: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    isDemo: {
      type: Boolean,
      default: false,
      select: false,
    },
  },
  { timestamps: true }
);

userSchema.set("toJSON", {
  transform(document, result) {
    delete result.passwordHash;
    delete result.__v;
    return result;
  },
});

module.exports = mongoose.model("User", userSchema);
