export { MAX_ATTEMPTS, processRow, type OutboxRow, type Ports, type Outcome } from "./handlers";
export {
  createMailer,
  isUndeliverable,
  mailProvider,
  type MailProvider,
  type SendMail,
} from "./mailer";
export {
  drainOutbox,
  requeueOutbox,
  nextAttemptDelay,
  BACKOFF_MS,
  type DrainResult,
} from "./drain";
export { createPorts, siteUrlFromEnv } from "./ports";
export { templates, type Mail } from "./templates";
