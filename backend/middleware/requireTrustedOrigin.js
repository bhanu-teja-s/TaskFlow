function requireTrustedOrigin(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

  return (req, res, next) => {
    if (safeMethods.has(req.method) || allowed.has(req.get("origin"))) {
      return next();
    }
    return res.status(403).json({ message: "Untrusted request origin" });
  };
}

module.exports = requireTrustedOrigin;
