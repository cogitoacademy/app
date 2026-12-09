import { ORPCError } from "@orpc/server";
import { DomainError } from "../../lib/domain-errors";
import {
  notFound,
  badRequest,
  forbidden,
  conflict,
  internalServerError,
} from "../../lib/errors";

export class ProfileNotFoundError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super("PROFILE_NOT_FOUND", "Profile not found", { userId });
  }
}

export class ValidationRequiredError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super("VALIDATION_REQUIRED", "Account validation required", { userId });
  }
}

export class StudentSearchForbiddenError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super(
      "STUDENT_SEARCH_FORBIDDEN",
      "Student search is only available to students",
      {
        userId,
      },
    );
  }
}

export class AccountDeletionBlockedError extends DomainError {
  readonly domain = "auth";
  constructor(
    userId: string,
    readonly reasons: string[] = [],
  ) {
    super(
      "ACCOUNT_DELETE_BLOCKED",
      "This account cannot be deleted because it has bookings, payments, Marks, class enrollments, or referral activity. Contact support to close it.",
      { userId, reasons },
    );
  }
}

export class AccountDeletionConfirmationError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super(
      "ACCOUNT_DELETE_CONFIRMATION",
      "Type this account's email address to confirm deletion.",
      { userId },
    );
  }
}

export class AccountDeletionPasswordRequiredError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super(
      "ACCOUNT_DELETE_PASSWORD_REQUIRED",
      "Enter your password to confirm account deletion.",
      { userId },
    );
  }
}

export class AccountDeletionInvalidPasswordError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string) {
    super("ACCOUNT_DELETE_INVALID_PASSWORD", "That password is incorrect.", {
      userId,
    });
  }
}

export class AccountDeletionUnsupportedRoleError extends DomainError {
  readonly domain = "auth";
  constructor(userId: string, role: string) {
    super(
      "ACCOUNT_DELETE_UNSUPPORTED_ROLE",
      "Only student accounts can be deleted here. Contact support.",
      { userId, role },
    );
  }
}

export function mapAuthError(err: DomainError): ORPCError<string, undefined> {
  if (err instanceof ProfileNotFoundError) return notFound(err.message, err);
  if (err instanceof ValidationRequiredError)
    return badRequest(err.message, err);
  if (err instanceof StudentSearchForbiddenError)
    return forbidden(err.message, err);
  if (err instanceof AccountDeletionBlockedError)
    return conflict(err.message, err);
  if (
    err instanceof AccountDeletionConfirmationError ||
    err instanceof AccountDeletionPasswordRequiredError ||
    err instanceof AccountDeletionInvalidPasswordError
  )
    return badRequest(err.message, err);
  if (err instanceof AccountDeletionUnsupportedRoleError)
    return forbidden(err.message, err);
  return internalServerError(err.message, err);
}
