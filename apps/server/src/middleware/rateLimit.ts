import rateLimit from "express-rate-limit";

/*
 * Per-IP rate limits. Note: without TRUST_PROXY, req.ip is the direct peer
 * address - correct for the default LAN deployment. Behind a reverse proxy,
 * set TRUST_PROXY=1 or every client will share the proxy's IP.
 */

export const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down and try again shortly." },
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // only failed attempts count against the limit
  message: { error: "Too many sign-in attempts. Please wait a few minutes and try again." },
});

export const createRequestLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many song requests from this device. Please wait a few minutes before requesting again." },
});

export const searchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many searches. Please slow down." },
});
