const express = require("express");
const Activity = require("../models/Activity");

function createActivityRouter(ActivityModel = Activity) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const activities = await ActivityModel.find({
        owner: req.auth.userId,
      })
        .sort({ createdAt: -1 })
        .limit(5);
      res.status(200).json(activities);
    } catch {
      res.status(500).json({ message: "Failed to fetch recent activity" });
    }
  });

  return router;
}

const router = createActivityRouter();
router.createActivityRouter = createActivityRouter;

module.exports = router;
