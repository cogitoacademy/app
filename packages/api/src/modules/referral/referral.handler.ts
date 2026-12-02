import { ORPCError } from "@orpc/server";
import type { Context } from "../../context";
import { ReferralError } from "./referral.errors";
import type { ReferralService } from "./referral.service";
import type { StudentTermsConsent } from "@cogito-app/auth/student-terms";

function throwReferralRpcError(error: unknown): never {
  if (!(error instanceof ReferralError)) throw error;
  const code =
    error.code === "REFERRAL_STUDENT_ONLY"
      ? "FORBIDDEN"
      : error.code === "REFERRAL_CHOICE_REQUIRED"
        ? "FORBIDDEN"
        : error.code === "REFERRAL_SETTINGS_CONFLICT" ||
            error.code === "REFERRAL_CODE_TAKEN" ||
            error.code === "REFERRAL_CODE_EXHAUSTED" ||
            error.code === "KOL_SETTLEMENT_CONFLICT"
          ? "CONFLICT"
          : "BAD_REQUEST";
  throw new ORPCError(code, { message: error.message });
}

async function run<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    return throwReferralRpcError(error);
  }
}

export function createReferralHandler(service: ReferralService) {
  return {
    listUsage: ({
      input,
    }: {
      input: Parameters<ReferralService["listUsage"]>[0];
    }) => run(() => service.listUsage(input)),
    saveGoogleChoice: ({
      context,
      input,
    }: {
      context: Context;
      input: { code: string | null; consent: StudentTermsConsent };
    }) => run(() => service.saveGoogleChoice(context.session!.user.id, input)),

    getMine: ({ context }: { context: Context }) =>
      run(() => service.getMine(context.session!.user.id)),

    getSettings: () => run(() => service.getSettings()),

    updateSettings: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["updateSettings"]>[1];
    }) => run(() => service.updateSettings(context.session!.user.id, input)),

    createKolCampaign: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["createKolCampaign"]>[1];
    }) => run(() => service.createKolCampaign(context.session!.user.id, input)),

    exportKolMonthly: ({ input }: { input: { month: string } }) =>
      run(() => service.exportKolMonthly(input)),
    getKolSettlement: ({
      input,
    }: {
      input: Parameters<ReferralService["getKolSettlement"]>[0];
    }) => run(() => service.getKolSettlement(input)),
    recordKolTransfer: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["recordKolTransfer"]>[1];
    }) => run(() => service.recordKolTransfer(context.session!.user.id, input)),
    adjustKolCommission: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["adjustKolCommission"]>[1];
    }) =>
      run(() => service.adjustKolCommission(context.session!.user.id, input)),
    listKolCampaigns: () => run(() => service.listKolCampaigns()),

    setKolCampaignPaused: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["setKolCampaignPaused"]>[1];
    }) =>
      run(() => service.setKolCampaignPaused(context.session!.user.id, input)),

    extendKolCampaign: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["extendKolCampaign"]>[1];
    }) => run(() => service.extendKolCampaign(context.session!.user.id, input)),

    retireKolCampaign: ({
      context,
      input,
    }: {
      context: Context;
      input: Parameters<ReferralService["retireKolCampaign"]>[1];
    }) => run(() => service.retireKolCampaign(context.session!.user.id, input)),

    listKolCommissions: ({
      input,
    }: {
      input: Parameters<ReferralService["listKolCommissions"]>[0];
    }) => run(() => service.listKolCommissions(input)),
  };
}

export type ReferralHandler = ReturnType<typeof createReferralHandler>;
