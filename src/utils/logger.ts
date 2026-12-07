/**
 * @file logger.ts
 * @brief Core logging mechanism for the Vectoria application.
 * @details Provides structured, leveled console logging configurable via environment variables or runtime calls.
 */

/**
 * @brief Severity levels controlling which log messages are emitted.
 */
export enum LogLevel {
  /** @brief Detailed diagnostic traces for development and debugging. */
  DEBUG = 0,
  /** @brief High-level lifecycle and user-action events. */
  INFO = 1,
  /** @brief Recoverable issues and fallback notifications. */
  WARN = 2,
  /** @brief Critical operational failures and uncaught exceptions. */
  ERROR = 3,
}

/**
 * @brief Resolves the initial log level from Vite environment configuration.
 * @returns Initial LogLevel parsed from VITE_LOG_LEVEL or LogLevel.INFO by default.
 */
function resolveInitialLogLevel(): LogLevel {
  const envLevel =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_LOG_LEVEL
      ? String(import.meta.env.VITE_LOG_LEVEL).toUpperCase()
      : 'INFO';
  switch (envLevel) {
    case 'DEBUG':
      return LogLevel.DEBUG;
    case 'WARN':
      return LogLevel.WARN;
    case 'ERROR':
      return LogLevel.ERROR;
    default:
      return LogLevel.INFO;
  }
}

/**
 * @brief Static utility class for centralized application logging.
 */
export class Logger {
  /** @brief Minimum severity level required for a message to be emitted. */
  private static currentLevel: LogLevel = resolveInitialLogLevel();

  /**
   * @brief Sets the minimum log level threshold.
   * @param level The required LogLevel threshold.
   */
  static setLevel(level: LogLevel): void {
    this.currentLevel = level;
  }

  /**
   * @brief Returns the currently active minimum log level.
   * @returns Current LogLevel threshold.
   */
  static getLevel(): LogLevel {
    return this.currentLevel;
  }

  /**
   * @brief Formats and outputs a log message to the matching console method.
   * @param level Severity level of the message.
   * @param context Subsystem or module originating the log.
   * @param message Human-readable log message.
   * @param data Optional structured payload attached to the console output.
   */
  private static log(level: LogLevel, context: string, message: string, data?: unknown): void {
    if (level < this.currentLevel) return;

    const timestamp = new Date().toISOString();
    const levelString = LogLevel[level].padEnd(5, ' ');
    const prefix = `[${timestamp}] [${levelString}] [${context}]`;

    switch (level) {
      case LogLevel.DEBUG:
        console.debug(`${prefix} ${message}`, data !== undefined ? data : '');
        break;
      case LogLevel.INFO:
        console.info(`${prefix} ${message}`, data !== undefined ? data : '');
        break;
      case LogLevel.WARN:
        console.warn(`${prefix} ${message}`, data !== undefined ? data : '');
        break;
      case LogLevel.ERROR:
        console.error(`${prefix} ${message}`, data !== undefined ? data : '');
        break;
    }
  }

  /**
   * @brief Logs a debug-level diagnostic message.
   * @param context Originating subsystem name.
   * @param message Diagnostic message.
   * @param data Optional structured payload.
   */
  static debug(context: string, message: string, data?: unknown): void {
    this.log(LogLevel.DEBUG, context, message, data);
  }

  /**
   * @brief Logs an informational event message.
   * @param context Originating subsystem name.
   * @param message Informational message.
   * @param data Optional structured payload.
   */
  static info(context: string, message: string, data?: unknown): void {
    this.log(LogLevel.INFO, context, message, data);
  }

  /**
   * @brief Logs a recoverable warning message.
   * @param context Originating subsystem name.
   * @param message Warning description.
   * @param data Optional structured payload.
   */
  static warn(context: string, message: string, data?: unknown): void {
    this.log(LogLevel.WARN, context, message, data);
  }

  /**
   * @brief Logs an error message.
   * @param context Originating subsystem name.
   * @param message Error description.
   * @param data Optional structured payload or exception object.
   */
  static error(context: string, message: string, data?: unknown): void {
    this.log(LogLevel.ERROR, context, message, data);
  }
}
