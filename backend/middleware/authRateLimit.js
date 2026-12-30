import { rateLimit } from "express-rate-limit";

const createAuthLimiter = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message },
  });

export const loginRateLimit = createAuthLimiter(
  15 * 60 * 1000,
  10,
  "Too many login attempts. Please try again later."
);

export const registrationRateLimit = createAuthLimiter(
  60 * 60 * 1000,
  5,
  "Too many registration attempts. Please try again later."
);

export const recoveryRequestRateLimit = createAuthLimiter(
  60 * 60 * 1000,
  3,
  "Too many password recovery requests. Please try again later."
);

export const recoveryVerificationRateLimit = createAuthLimiter(
  15 * 60 * 1000,
  10,
  "Too many password recovery attempts. Please try again later."
);

export const googleAuthRateLimit = createAuthLimiter(
  15 * 60 * 1000,
  10,
  "Too many Google authentication attempts. Please try again later."
);
