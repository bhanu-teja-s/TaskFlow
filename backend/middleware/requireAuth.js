const User = require("../models/User");

function logAuthError(error) {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(`Session authentication failed (${errorType})`);
}

function requireAuth(UserModel = User) {
  return async (req, res, next) => {
    if (!req.session?.userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const user = await UserModel.findById(req.session.userId).select(
        "_id +isDemo"
      );
      if (!user) {
        return req.session.destroy((error) => {
          if (error) {
            logAuthError(error);
            return res.status(500).json({
              message: "Failed to verify session",
            });
          }
          return res.status(401).json({
            message: "Authentication required",
          });
        });
      }

      req.auth = { userId: String(user._id), isDemo: user.isDemo === true };
      return next();
    } catch (error) {
      if (error.name === "CastError") {
        return res.status(401).json({ message: "Authentication required" });
      }
      logAuthError(error);
      return res.status(500).json({ message: "Failed to verify session" });
    }
  };
}

module.exports = requireAuth;
