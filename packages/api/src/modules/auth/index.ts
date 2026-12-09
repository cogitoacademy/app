import type { DbType } from "../../lib/db";
import type { AuditPort } from "../audit/audit.service";
import { createAuthRepo } from "./auth.repo";
import { createAuthService } from "./auth.service";
import { createAuthHandler } from "./auth.handler";
import type { AuthService } from "./auth.service";
import type { AuthHandler, AuthHandlerDeps } from "./auth.handler";
import type { WalletSnapshot } from "../wallet/wallet.service";

export type AuthModule = ReturnType<typeof createAuthModule>;

export interface AuthWalletPort {
  getOrCreate(userId: string): Promise<WalletSnapshot>;
}

export function createAuthModule(deps: {
  db: DbType;
  wallet: AuthWalletPort;
  audit: AuditPort;
  /** Clears every Better Auth session for the user from cache and database. */
  revokeSessions: (userId: string) => Promise<void>;
  verifyPassword: AuthHandlerDeps["verifyPassword"];
}) {
  const repo = createAuthRepo();
  const service = createAuthService({
    authRepo: repo,
    walletPort: deps.wallet,
    db: deps.db,
    audit: deps.audit,
    revokeSessions: deps.revokeSessions,
  });
  const handler = createAuthHandler(service, {
    verifyPassword: deps.verifyPassword,
  });
  return { service, handler };
}

export type { AuthService, AuthHandler };
