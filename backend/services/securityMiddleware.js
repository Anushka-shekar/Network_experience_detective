function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-XSS-Protection", "0");
  next();
}

function createRateLimiter({ windowMs = 60_000, max = 30, name = "api" } = {}) {
  const hits = new Map();

  // Periodic cleanup of expired buckets so memory stays bounded.
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) hits.delete(key);
    }
  }, Math.max(30_000, windowMs));
  cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${name}:${clientIp}`;
    const now = Date.now();
    let bucket = hits.get(key);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      hits.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (bucket.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded for ${name}. Try again in ${retryAfterSec} seconds.`
      });
    }

    return next();
  };
}

module.exports = {
  createRateLimiter,
  securityHeaders
};
