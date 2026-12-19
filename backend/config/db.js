
const mongoose = require("mongoose");

function redactSensitiveText(value, mongoUri) {
  let text = value;
  const secrets = new Set();
  if (typeof mongoUri === "string" && mongoUri) {
    secrets.add(mongoUri);
    try {
      const parsedUri = new URL(mongoUri);
      for (const credential of [parsedUri.username, parsedUri.password]) {
        if (credential) {
          secrets.add(credential);
          try {
            secrets.add(decodeURIComponent(credential));
          } catch {
            // Keep the encoded credential when it is malformed.
          }
        }
      }
      for (const [key, value] of parsedUri.searchParams) {
        if (/(?:pass|pwd|token|secret|credential|^user$|username)/i.test(key)) {
          if (value) {
            secrets.add(value);
          }
        }
      }
    } catch {
      // The URI itself is still redacted below if it appears in the message.
    }
  }

  for (const secret of [...secrets].sort((left, right) => right.length - left.length)) {
    const escapedSecret = secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(escapedSecret, "gi"), "[REDACTED]");
  }
  return text
    .replace(/\bmongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "mongodb://[REDACTED]")
    .replace(
      /\b(username|user|password|passwd|pwd|token|secret|credential|credentials)\b\s*([=:])\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1$2[REDACTED]"
    );
}

function sanitizeMongoError(error, mongoUri = process.env.MONGODB_URI) {
  const errorName =
    typeof error?.name === "string" &&
    /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(error.name)
      ? error.name
      : "Error";
  const errorCode =
    typeof error?.code === "number"
      ? String(error.code)
      : typeof error?.code === "string" &&
          /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)
        ? error.code
        : "unknown";
  const rawMessage =
    typeof error?.message === "string"
      ? error.message
      : "No error message available";
  const message = redactSensitiveText(rawMessage, mongoUri)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
  const stack =
    typeof error?.stack === "string"
      ? redactSensitiveText(error.stack, mongoUri)
          .replace(/\r\n?/g, "\n")
          .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
          .slice(0, 8000)
      : "";

  return {
    name: errorName,
    code: errorCode,
    message: message || "No error message available",
    stack,
  };
}

async function connectDB() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB Atlas connected successfully!");
  } catch (error) {
    const details = sanitizeMongoError(error, process.env.MONGODB_URI);
    console.error(
      `MongoDB connection failed (name=${details.name}, code=${details.code}): ${details.message}`
    );
    process.exit(1);
  }
}

module.exports = connectDB;
module.exports.sanitizeMongoError = sanitizeMongoError;
