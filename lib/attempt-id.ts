/** Attempt ids are random UUIDs created in the browser when a quiz is started. */
export const isAttemptId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
