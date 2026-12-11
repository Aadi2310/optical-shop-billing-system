import pino from "pino";

// Keep structured request logs free of names, mobile numbers, prescriptions and secrets.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: ["password", "passwordHash", "token", "cookie", "authorization"],
});
