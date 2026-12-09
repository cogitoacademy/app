"use client";

import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@cogito-app/ui/components/selia/button";
import {
  Card,
  CardBody,
  CardHeader,
  CardTitle,
} from "@cogito-app/ui/components/selia/card";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@cogito-app/ui/components/selia/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@cogito-app/ui/components/selia/field";
import { Input } from "@cogito-app/ui/components/selia/input";
import { Text } from "@cogito-app/ui/components/selia/text";
import { toastManager } from "@cogito-app/ui/components/selia/toast";

import { authClient } from "@/lib/auth-client";
import { getUserFacingError } from "@/lib/error-message";
import { client } from "@/utils/orpc";

/**
 * Self-service deletion for student accounts with no financial, learning, or
 * referral history. Accounts with activity are redirected to support because
 * their wallet, payments, bookings, and counterparties must be handled
 * deliberately.
 */
export function DeleteAccountCard({ email }: { email: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      await client.auth.deleteAccount({
        confirmEmail: confirmEmail.trim(),
        ...(password ? { password } : {}),
      });
    },
    onSuccess: async () => {
      setOpen(false);
      toastManager.add({
        title: "Account deleted",
        description:
          "You can create a new account with the same email address.",
        type: "success",
      });
      await authClient.signOut().catch(() => undefined);
      queryClient.clear();
      navigate({ to: "/login" });
    },
    onError: (failure: Error) => setError(getUserFacingError(failure)),
  });

  const resetDialog = () => {
    setConfirmEmail("");
    setPassword("");
    setError(null);
  };

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && mutation.isPending) return;
    setOpen(nextOpen);
    if (nextOpen) resetDialog();
  };

  return (
    <Card className="mb-6 border-danger-border/40">
      <CardHeader>
        <CardTitle>Delete account</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        <Text className="text-sm text-muted">
          Permanently remove your account and sign-in access. You can only
          delete an account with no bookings, payments, Marks, class
          enrollments, or referral history. If the account has any of these,
          contact support.
        </Text>
        <Button
          type="button"
          variant="danger"
          className="w-full sm:w-fit"
          onClick={() => changeOpen(true)}
        >
          Delete my account
        </Button>
      </CardBody>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogPopup>
          <DialogHeader className="flex-col items-start gap-1.5">
            <DialogTitle>Delete this account?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Your profile and sign-in credentials will
              be removed.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Field>
              <FieldLabel htmlFor="delete-account-email" required>
                Type {email} to confirm
              </FieldLabel>
              <Input
                id="delete-account-email"
                name="delete-account-email"
                type="email"
                autoComplete="email"
                value={confirmEmail}
                onChange={(event) => setConfirmEmail(event.target.value)}
                disabled={mutation.isPending}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="delete-account-password">
                Password
              </FieldLabel>
              <Input
                id="delete-account-password"
                name="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={mutation.isPending}
              />
              <FieldDescription>
                Required if you sign in with a password. Google sign-in accounts
                confirm with the email address only.
              </FieldDescription>
            </Field>
            {error ? <FieldError role="alert">{error}</FieldError> : null}
          </DialogBody>
          <DialogFooter className="flex-col-reverse items-stretch sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => changeOpen(false)}
              className="w-full sm:w-auto"
            >
              Keep my account
            </Button>
            <Button
              type="button"
              variant="danger"
              progress={mutation.isPending}
              disabled={
                mutation.isPending ||
                confirmEmail.trim().toLowerCase() !== email.trim().toLowerCase()
              }
              onClick={() => {
                setError(null);
                mutation.mutate();
              }}
              className="w-full sm:w-auto"
            >
              Delete account
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </Card>
  );
}
