"use client";

import Loader from "@/components/loader";

import { createPortal } from "react-dom";
import {
  IconAlertTriangle,
  IconArchive,
  IconCalendarUp,
  IconDots,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconSpeakerphone,
} from "@tabler/icons-react";
import { EmptyState } from "@/components/empty-state";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@cogito-app/ui/components/selia/badge";
import { Button } from "@cogito-app/ui/components/selia/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@cogito-app/ui/components/selia/field";
import { Heading } from "@cogito-app/ui/components/selia/heading";
import { Input } from "@cogito-app/ui/components/selia/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "@cogito-app/ui/components/selia/menu";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectList,
  SelectItem,
} from "@cogito-app/ui/components/selia/select";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@cogito-app/ui/components/selia/table";
import { Text } from "@cogito-app/ui/components/selia/text";
import { Textarea } from "@cogito-app/ui/components/selia/textarea";
import { toastManager } from "@cogito-app/ui/components/selia/toast";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { CrossBrowserDateTimeInput } from "@/components/booking/minute-time-input";
import { orpc } from "@/utils/orpc";
import {
  emptyCampaignDraft,
  parseCampaignDraft,
  type CampaignDraft,
} from "./kol-campaign-input";

const labels = {
  name: "Campaign name",
  code: "Referral code",
  welcomeMarks: "Marks for code users",
  campaignType: "Campaign type",
  partnerName: "Partner / KOL name (optional)",
  bankName: "Bank name (optional)",
  bankAccountNumber: "Bank account number (optional)",
  bankAccountHolderName: "Account holder name (optional)",
  notes: "Notes (optional)",
  activationAt: "Activation (WIB, optional)",
  expiresAt: "Expiry (WIB)",
  attributionWindowDays: "Attribution window (days)",
  flatAmountIdr: "Flat commission (IDR)",
  percent: "Commission (%)",
};
const placeholders: Partial<Record<keyof CampaignDraft, string>> = {
  name: "Rafsi Albar - September 2026 Launch",
};
const wibDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Asia/Jakarta",
});
const wibTime = new Intl.DateTimeFormat("en-GB", {
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function toWibDateTimeInput(value: Date | string) {
  return new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  })
    .format(new Date(value))
    .replace(" ", "T");
}

function campaignStatus(
  campaign: {
    activationAt: Date | string;
    expiresAt: Date | string;
    pausedAt: Date | string | null;
    retiredAt: Date | string | null;
  },
  now: Date,
) {
  if (campaign.retiredAt)
    return { label: "Retired", variant: "secondary" as const };
  if (now >= new Date(campaign.expiresAt))
    return { label: "Expired", variant: "danger" as const };
  if (campaign.pausedAt)
    return { label: "Paused", variant: "warning" as const };
  if (now < new Date(campaign.activationAt))
    return { label: "Scheduled", variant: "info" as const };
  return { label: "Active", variant: "success" as const };
}

export function KolCampaignsSection({
  actionsContainer,
  enabled = true,
}: {
  actionsContainer: HTMLElement | null;
  enabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    ...orpc.adminReferral.listKolCampaigns.queryOptions(),
    retry: false,
    enabled,
  });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ ...emptyCampaignDraft });
  const [errors, setErrors] = useState<
    Partial<Record<keyof CampaignDraft, string>>
  >({});
  const [pauseTarget, setPauseTarget] = useState<{
    id: string;
    name: string;
    paused: boolean;
  } | null>(null);
  const [pauseReason, setPauseReason] = useState("");
  const [pauseError, setPauseError] = useState<string | null>(null);
  const pauseMutation = useMutation(
    orpc.adminReferral.setKolCampaignPaused.mutationOptions({
      retry: false,
      onSuccess: () => {
        const wasPaused = pauseTarget?.paused;
        setPauseTarget(null);
        setPauseReason("");
        setPauseError(null);
        toastManager.add({
          title: wasPaused ? "Campaign resumed" : "Campaign paused",
          description: wasPaused
            ? "New signups can use this code again."
            : "Existing signups keep their earned commission window.",
          type: "success",
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.adminReferral.listKolCampaigns.key(),
        });
      },
      onError: (error) => setPauseError(error.message),
    }),
  );
  const [extendTarget, setExtendTarget] = useState<{
    id: string;
    name: string;
    expiresAt: Date | string;
  } | null>(null);
  const [extendExpiry, setExtendExpiry] = useState("");
  const [extendReason, setExtendReason] = useState("");
  const [extendError, setExtendError] = useState<string | null>(null);
  const extendMutation = useMutation(
    orpc.adminReferral.extendKolCampaign.mutationOptions({
      retry: false,
      onSuccess: () => {
        setExtendTarget(null);
        setExtendExpiry("");
        setExtendReason("");
        setExtendError(null);
        toastManager.add({
          title: "Campaign expiry extended",
          description:
            "New signups can use the code until the new expiry. Saved terms and existing referral choices are unchanged.",
          type: "success",
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.adminReferral.listKolCampaigns.key(),
        });
      },
      onError: (error) => setExtendError(error.message),
    }),
  );
  const [retireTarget, setRetireTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [retireReason, setRetireReason] = useState("");
  const [retireError, setRetireError] = useState<string | null>(null);
  const retireMutation = useMutation(
    orpc.adminReferral.retireKolCampaign.mutationOptions({
      retry: false,
      onSuccess: () => {
        setRetireTarget(null);
        setRetireReason("");
        setRetireError(null);
        toastManager.add({
          title: "Campaign retired",
          description:
            "New signups are stopped. Attribution, commissions and saved referral choices are preserved, and the code stays reserved.",
          type: "success",
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.adminReferral.listKolCampaigns.key(),
        });
      },
      onError: (error) => setRetireError(error.message),
    }),
  );
  const create = useMutation(
    orpc.adminReferral.createKolCampaign.mutationOptions({
      retry: false,
      onSuccess: () => {
        setDraft({ ...emptyCampaignDraft });
        setErrors({});
        toastManager.add({ title: "Campaign created", type: "success" });
        void queryClient.invalidateQueries({
          queryKey: orpc.adminReferral.listKolCampaigns.key(),
        });
      },
    }),
  );

  const now = new Date();

  return (
    <section
      id="kol-campaigns-section"
      aria-labelledby="kol-campaigns-heading"
      className="min-w-0 [overflow-wrap:anywhere]"
    >
      {actionsContainer
        ? createPortal(
            <>
              <Button
                type="button"
                variant="secondary"
                aria-expanded={open}
                aria-controls="kol-campaign-form"
                onClick={() => setOpen(!open)}
              >
                {open ? "Hide creation form" : "Create campaign"}
              </Button>
              <Button
                type="button"
                variant="plain"
                size="icon"
                aria-label="Refresh campaigns"
                title="Refresh campaigns"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <IconRefresh aria-hidden />
              </Button>
            </>,
            actionsContainer,
          )
        : null}
      <div className="space-y-1">
        <Heading id="kol-campaigns-heading" level={2} size="sm">
          Campaigns
        </Heading>
        <Text className="max-w-2xl text-sm text-muted">
          Create referral codes for internal partnerships or KOLs. Commission,
          attribution, code and welcome Marks stay locked after creation. Extend
          an expiry without changing those terms, or retire a campaign to stop
          new signups while keeping history. Student friend codes are separate
          and available to verified students on their My referrals page.
        </Text>
      </div>
      <div className="mt-5 space-y-5">
        <form
          id="kol-campaign-form"
          hidden={!open}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (create.isPending) return;
            const result = parseCampaignDraft(draft);
            setErrors(result.errors);
            if (result.input) create.mutate(result.input);
            else {
              const key = (
                Object.keys(labels) as Array<keyof CampaignDraft>
              ).find((field) => result.errors[field]);
              if (key) document.getElementById(`kol-${key}`)?.focus();
            }
          }}
        >
          <fieldset disabled={create.isPending} className="min-w-0 space-y-4">
            <legend className="sr-only">Create campaign</legend>
            <Text className="text-sm text-muted">
              Partner details and bank information are optional. Activation
              defaults to now. Use 4–32 letters or digits for the code; it is
              saved uppercase. Internal campaigns can have zero commission. KOL
              campaigns require a flat commission, a percentage, or both above
              zero.
            </Text>
            <div className="grid gap-4 lg:grid-cols-2">
              {(Object.keys(labels) as Array<keyof CampaignDraft>).map(
                (key) => (
                  <Field key={key} invalid={!!errors[key]}>
                    <FieldLabel htmlFor={`kol-${key}`}>
                      {labels[key]}
                    </FieldLabel>
                    {key === "campaignType" ? (
                      <Select
                        value={draft.campaignType}
                        onValueChange={(value) => {
                          if (value === "internal" || value === "kol")
                            setDraft({ ...draft, campaignType: value });
                        }}
                      >
                        <SelectTrigger
                          id="kol-campaignType"
                          aria-label="Campaign type"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectList>
                            <SelectItem value="internal">
                              Internal / partnership
                            </SelectItem>
                            <SelectItem value="kol">KOL</SelectItem>
                          </SelectList>
                        </SelectPopup>
                      </Select>
                    ) : key === "notes" ? (
                      <Textarea
                        id="kol-notes"
                        value={draft.notes}
                        maxLength={600}
                        aria-invalid={!!errors.notes}
                        aria-describedby={
                          errors.notes ? "kol-notes-error" : undefined
                        }
                        onChange={(event) =>
                          setDraft({ ...draft, notes: event.target.value })
                        }
                      />
                    ) : key === "activationAt" || key === "expiresAt" ? (
                      <div
                        role="group"
                        aria-label={labels[key]}
                        aria-describedby={
                          errors[key] ? `kol-${key}-error` : undefined
                        }
                      >
                        <CrossBrowserDateTimeInput
                          id={`kol-${key}`}
                          value={draft[key]}
                          onChange={(value) =>
                            setDraft({ ...draft, [key]: value })
                          }
                          disabled={create.isPending}
                          timeAriaLabel={`${labels[key]} time`}
                        />
                      </div>
                    ) : (
                      <Input
                        id={`kol-${key}`}
                        name={key}
                        autoComplete="off"
                        value={draft[key]}
                        placeholder={placeholders[key]}
                        maxLength={
                          [
                            "name",
                            "partnerName",
                            "bankName",
                            "bankAccountNumber",
                            "bankAccountHolderName",
                          ].includes(key)
                            ? 100
                            : key === "code"
                              ? 32
                              : undefined
                        }
                        inputMode={
                          key === "percent"
                            ? "decimal"
                            : key === "attributionWindowDays" ||
                                key === "flatAmountIdr" ||
                                key === "welcomeMarks"
                              ? "numeric"
                              : "text"
                        }
                        aria-invalid={!!errors[key]}
                        aria-describedby={
                          [
                            key === "name" ? "kol-name-description" : null,
                            key === "welcomeMarks"
                              ? "kol-welcomeMarks-description"
                              : null,
                            errors[key] ? `kol-${key}-error` : null,
                          ]
                            .filter(Boolean)
                            .join(" ") || undefined
                        }
                        onChange={(event) =>
                          setDraft({ ...draft, [key]: event.target.value })
                        }
                      />
                    )}
                    {key === "name" ? (
                      <FieldDescription id="kol-name-description">
                        Use a campaign title, such as UGM Competition - November
                        2026.
                      </FieldDescription>
                    ) : null}
                    {key === "welcomeMarks" ? (
                      <FieldDescription id="kol-welcomeMarks-description">
                        Marks credited to each person who signs up with this
                        code. Enter 0 to give no Marks. Saved campaign rewards
                        are fixed.
                      </FieldDescription>
                    ) : null}
                    {errors[key] ? (
                      <Text
                        id={`kol-${key}-error`}
                        className="text-sm text-danger"
                      >
                        {errors[key]}
                      </Text>
                    ) : null}
                  </Field>
                ),
              )}
            </div>
            {Object.keys(errors).length ? (
              <Text role="alert">Check the highlighted campaign fields.</Text>
            ) : null}
            <Button
              type="submit"
              disabled={create.isPending}
              progress={create.isPending}
            >
              {create.isPending ? "Creating campaign…" : "Save campaign"}
            </Button>
          </fieldset>
          {create.isError ? (
            <Text role="alert" className="mt-3 text-danger">
              {create.error.message} Your entries are preserved. If the result
              is uncertain, refresh the campaign list before submitting again.
            </Text>
          ) : null}
        </form>
        {query.isPending ? (
          <Loader />
        ) : query.isError ? (
          <>
            <div role="alert" className="sr-only">
              campaign list failed to load.
            </div>
            <EmptyState
              className="rounded-lg border border-dashed border-border"
              icon={<IconAlertTriangle />}
              title="We couldn't load campaigns."
              description="Try again. Saved campaigns are unchanged."
              tone="danger"
              size="inline"
              action={
                <Button
                  variant="secondary"
                  onClick={() => void query.refetch()}
                >
                  Retry campaigns
                </Button>
              }
            />
          </>
        ) : !query.data?.length ? (
          <EmptyState
            className="rounded-lg border border-dashed border-border"
            icon={<IconSpeakerphone />}
            title="No campaigns yet."
            description="Create a code with saved commission terms."
            size="inline"
            tone="secondary"
            action={
              !open ? (
                <Button variant="secondary" onClick={() => setOpen(true)}>
                  Create your first campaign
                </Button>
              ) : undefined
            }
          />
        ) : (
          <TableContainer>
            <Table aria-label="Saved campaigns" className="min-w-max">
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Marks for code users</TableHead>
                  <TableHead>Type / partner</TableHead>
                  <TableHead>Bank details</TableHead>
                  <TableHead>Activation</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Attribution</TableHead>
                  <TableHead>Commission</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.map((campaign) => {
                  const activationAt = new Date(campaign.activationAt);
                  const expiresAt = new Date(campaign.expiresAt);
                  const status = campaignStatus(campaign, now);
                  return (
                    <TableRow key={campaign.id}>
                      <TableCell className="font-medium">
                        {campaign.name}
                        {campaign.notes ? (
                          <Text className="max-w-xs whitespace-normal text-sm text-muted">
                            {campaign.notes}
                          </Text>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono">
                        {campaign.code}
                      </TableCell>
                      <TableCell>{campaign.welcomeMarks} Marks</TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {campaign.campaignType === "internal"
                            ? "Internal / partnership"
                            : "KOL"}
                        </Badge>
                        <Text>{campaign.partnerName || "Not provided"}</Text>
                      </TableCell>
                      <TableCell>
                        <div>{campaign.bankName || "Bank not provided"}</div>
                        <Text className="font-mono">
                          {campaign.bankAccountNumber ||
                            "Account number not provided"}
                        </Text>
                        <Text className="text-muted">
                          {campaign.bankAccountHolderName ||
                            "Account holder not provided"}
                        </Text>
                      </TableCell>
                      <TableCell>
                        <div>{wibDate.format(activationAt)}</div>
                        <Text className="text-sm text-muted">
                          {wibTime.format(activationAt)} WIB
                        </Text>
                      </TableCell>
                      <TableCell>
                        <div>{wibDate.format(expiresAt)}</div>
                        <Text className="text-sm text-muted">
                          {wibTime.format(expiresAt)} WIB
                        </Text>
                      </TableCell>
                      <TableCell>
                        {campaign.attributionWindowDays} days
                      </TableCell>
                      <TableCell>
                        <div>
                          Rp{campaign.flatAmountIdr.toLocaleString("id-ID")}
                        </div>
                        <Text className="text-sm text-muted">
                          + {campaign.percentBps / 100}%
                        </Text>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell>
                        {campaign.retiredAt ? (
                          <Text className="text-sm text-muted">—</Text>
                        ) : (
                          <Menu>
                            <MenuTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="plain"
                                  size="icon"
                                  aria-label={`Campaign actions for ${campaign.name}`}
                                />
                              }
                            >
                              <IconDots aria-hidden />
                            </MenuTrigger>
                            <MenuPopup align="end">
                              <MenuItem
                                onClick={() => {
                                  setExtendTarget({
                                    id: campaign.id,
                                    name: campaign.name,
                                    expiresAt: campaign.expiresAt,
                                  });
                                  setExtendExpiry(
                                    toWibDateTimeInput(campaign.expiresAt),
                                  );
                                  setExtendReason("");
                                  setExtendError(null);
                                }}
                              >
                                <IconCalendarUp aria-hidden /> Extend expiry
                              </MenuItem>
                              <MenuItem
                                onClick={() => {
                                  setPauseTarget({
                                    id: campaign.id,
                                    name: campaign.name,
                                    paused: Boolean(campaign.pausedAt),
                                  });
                                  setPauseReason("");
                                  setPauseError(null);
                                }}
                              >
                                {campaign.pausedAt ? (
                                  <IconPlayerPlay aria-hidden />
                                ) : (
                                  <IconPlayerPause aria-hidden />
                                )}
                                {campaign.pausedAt ? "Resume" : "Pause"}
                              </MenuItem>
                              <MenuItem
                                onClick={() => {
                                  setRetireTarget({
                                    id: campaign.id,
                                    name: campaign.name,
                                  });
                                  setRetireReason("");
                                  setRetireError(null);
                                }}
                              >
                                <IconArchive aria-hidden /> Retire campaign
                              </MenuItem>
                            </MenuPopup>
                          </Menu>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </div>
      <ConfirmationDialog
        open={pauseTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && pauseMutation.isPending) return;
          if (!nextOpen) {
            setPauseTarget(null);
            setPauseReason("");
            setPauseError(null);
          }
        }}
        title={
          pauseTarget?.paused
            ? `Resume ${pauseTarget.name}?`
            : `Pause ${pauseTarget?.name ?? "campaign"}?`
        }
        description={
          pauseTarget?.paused
            ? "New signups can use this code again. Existing referral choices are unchanged."
            : "Only new signups stop. Students already signed up keep their commission window."
        }
        confirmLabel={
          pauseTarget?.paused ? "Resume campaign" : "Pause campaign"
        }
        pending={pauseMutation.isPending}
        confirmDisabled={pauseReason.trim().length < 3}
        onConfirm={() => {
          if (!pauseTarget) return;
          pauseMutation.mutate({
            id: pauseTarget.id,
            paused: !pauseTarget.paused,
            reason: pauseReason.trim(),
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor="kol-pause-reason">Reason</FieldLabel>
          <Textarea
            id="kol-pause-reason"
            value={pauseReason}
            minLength={3}
            maxLength={600}
            required
            onChange={(event) => setPauseReason(event.target.value)}
          />
        </Field>
        {pauseError ? (
          <Text className="mt-2 text-sm text-danger-foreground" role="alert">
            {pauseError}
          </Text>
        ) : null}
      </ConfirmationDialog>
      <ConfirmationDialog
        open={extendTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && extendMutation.isPending) return;
          if (!nextOpen) {
            setExtendTarget(null);
            setExtendExpiry("");
            setExtendReason("");
            setExtendError(null);
          }
        }}
        title={`Extend ${extendTarget?.name ?? "campaign"}?`}
        description="Only the campaign expiry changes. Commission, attribution, code and welcome Marks stay locked, and existing referral choices keep their saved terms."
        confirmLabel="Extend expiry"
        pending={extendMutation.isPending}
        confirmDisabled={!extendExpiry || extendReason.trim().length < 3}
        onConfirm={() => {
          if (!extendTarget) return;
          setExtendError(null);
          const nextExpiry = new Date(`${extendExpiry}:00+07:00`);
          if (Number.isNaN(nextExpiry.getTime())) {
            setExtendError("Choose a valid expiry date and time.");
            return;
          }
          if (nextExpiry <= new Date(extendTarget.expiresAt)) {
            setExtendError("Choose a date later than the current expiry.");
            return;
          }
          if (nextExpiry <= now) {
            setExtendError("Choose a future date and time.");
            return;
          }
          extendMutation.mutate({
            id: extendTarget.id,
            expiresAt: nextExpiry,
            reason: extendReason.trim(),
          });
        }}
      >
        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor="kol-extend-expiry">
              New expiry (WIB)
            </FieldLabel>
            <CrossBrowserDateTimeInput
              id="kol-extend-expiry"
              value={extendExpiry}
              onChange={setExtendExpiry}
              min={
                extendTarget
                  ? toWibDateTimeInput(
                      new Date(
                        Math.max(
                          new Date(extendTarget.expiresAt).getTime(),
                          now.getTime(),
                        ),
                      ),
                    )
                  : undefined
              }
              disabled={extendMutation.isPending}
              timeAriaLabel="New expiry time"
            />
            {extendTarget ? (
              <FieldDescription>
                Currently {wibDate.format(new Date(extendTarget.expiresAt))},{" "}
                {wibTime.format(new Date(extendTarget.expiresAt))} WIB. The new
                expiry must be later.
              </FieldDescription>
            ) : null}
          </Field>
          <Field>
            <FieldLabel htmlFor="kol-extend-reason">Reason</FieldLabel>
            <Textarea
              id="kol-extend-reason"
              value={extendReason}
              minLength={3}
              maxLength={600}
              required
              disabled={extendMutation.isPending}
              onChange={(event) => setExtendReason(event.target.value)}
            />
          </Field>
          {extendError ? (
            <Text className="text-sm text-danger-foreground" role="alert">
              {extendError}
            </Text>
          ) : null}
        </div>
      </ConfirmationDialog>
      <ConfirmationDialog
        open={retireTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && retireMutation.isPending) return;
          if (!nextOpen) {
            setRetireTarget(null);
            setRetireReason("");
            setRetireError(null);
          }
        }}
        title={`Retire ${retireTarget?.name ?? "campaign"}?`}
        description="New signups stop immediately. Attribution, commissions and saved referral choices remain, but the code stays reserved and cannot be reused by a new campaign."
        confirmLabel="Retire campaign"
        confirmVariant="danger"
        pending={retireMutation.isPending}
        confirmDisabled={retireReason.trim().length < 3}
        onConfirm={() => {
          if (!retireTarget) return;
          retireMutation.mutate({
            id: retireTarget.id,
            reason: retireReason.trim(),
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor="kol-retire-reason">Reason</FieldLabel>
          <Textarea
            id="kol-retire-reason"
            value={retireReason}
            minLength={3}
            maxLength={600}
            required
            disabled={retireMutation.isPending}
            onChange={(event) => setRetireReason(event.target.value)}
          />
        </Field>
        {retireError ? (
          <Text className="mt-2 text-sm text-danger-foreground" role="alert">
            {retireError}
          </Text>
        ) : null}
      </ConfirmationDialog>
    </section>
  );
}
