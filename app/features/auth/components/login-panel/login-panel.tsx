import type { ComponentProps } from "react";
import { Form, Link } from "react-router";

import { PendingButton } from "~/components/shared/pending-button/pending-button";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/components/ui/alert/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "~/components/ui/card/card";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "~/components/ui/field/field";
import { Input } from "~/components/ui/input/input";
import { Separator } from "~/components/ui/separator/separator";
import type { AuthProviderStatus } from "~/lib/config.types";

export interface LoginActionData {
  login:
    | {
        status: "magic_link_sent";
        message: string;
      }
    | {
        status:
          | "auth_error"
          | "invalid_email"
          | "invalid_invite"
          | "provider_disabled"
          | "rate_limited";
        message: string;
        retryAfterSeconds?: number;
      };
}

interface LoginPanelProps {
  auth: AuthProviderStatus;
  result?: LoginActionData["login"] | undefined;
}

export function LoginPanel({ auth, result }: LoginPanelProps) {
  const googleReady = auth.databaseConfigured && auth.googleConfigured;
  const emailReady = auth.databaseConfigured && auth.emailMagicLinkConfigured;
  const hasInviteError = result?.status === "invalid_invite";

  return (
    <Card className="hover:translate-y-0 hover:border-border hover:shadow-card">
      <CardHeader className="gap-2 p-6 sm:p-7">
        <h2
          className="font-serif text-2xl font-extrabold leading-tight"
          data-slot="card-title"
        >
          Sign in to Askora
        </h2>
        <CardDescription>
          Existing accounts sign in directly. New accounts need an unused
          invite code.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6 pt-0 sm:p-7 sm:pt-0">
        <LoginResultAlert result={result} />

        <Form method="post">
          <div className="flex flex-col gap-5">
            <PendingButton
              className="h-11 w-full"
              disabled={!googleReady}
              name="intent"
              pendingText="Connecting to Google…"
              type="submit"
              value="google"
            >
              Continue with Google
            </PendingButton>

            <div className="flex items-center gap-3">
              <Separator className="flex-1" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                or
              </span>
              <Separator className="flex-1" />
            </div>

            <Field data-disabled={!emailReady ? true : undefined}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                aria-describedby="email-description"
                autoComplete="email"
                disabled={!emailReady}
                id="email"
                inputMode="email"
                name="email"
                placeholder="you@example.com"
                type="email"
              />
              <PendingButton
                className="w-full"
                disabled={!emailReady}
                name="intent"
                pendingText="Sending link…"
                type="submit"
                value="magic-link"
                variant="secondary"
              >
                Email me a magic link
              </PendingButton>
              <FieldDescription id="email-description">
                No password — we&apos;ll send a one-time sign-in link.
              </FieldDescription>
            </Field>

            <details
              className="group rounded-2xl border bg-surface px-4 py-3"
              open={hasInviteError || undefined}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md text-sm font-semibold text-foreground outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2">
                  <KeyRound
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                  New here? Add your invite code
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <Field className="mt-3">
                <FieldLabel className="sr-only" htmlFor="inviteCode">
                  Invite code
                </FieldLabel>
                <Input
                  aria-describedby="invite-description"
                  aria-invalid={hasInviteError || undefined}
                  autoComplete="one-time-code"
                  className="uppercase placeholder:normal-case"
                  id="inviteCode"
                  name="inviteCode"
                  placeholder="BETA-ACCESS-2026"
                />
                <FieldDescription id="invite-description">
                  Required once to create an account. Existing accounts can
                  leave this closed.
                </FieldDescription>
              </Field>
            </details>
          </div>
        </Form>

        <AuthConfigurationStatus auth={auth} />
      </CardContent>
      <CardFooter className="p-6 pt-0 sm:p-7 sm:pt-0">
        <p className="text-xs leading-5 text-muted-foreground">
          By continuing, you agree to the{" "}
          <Link
            className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
            to="/terms"
          >
            Terms
          </Link>{" "}
          and acknowledge the{" "}
          <Link
            className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
            to="/privacy"
          >
            Privacy policy
          </Link>
          .
        </p>
      </CardFooter>
    </Card>
  );
}

function LoginResultAlert({
  result,
}: {
  result: LoginActionData["login"] | undefined;
}) {
  if (result === undefined) {
    return null;
  }

  if (result.status === "magic_link_sent") {
    return (
      <Alert className="mb-5" variant="success">
        <MailCheck aria-hidden="true" />
        <AlertTitle>Check your email</AlertTitle>
        <AlertDescription>{result.message}</AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert className="mb-5" variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>Could not sign you in</AlertTitle>
      <AlertDescription>{result.message}</AlertDescription>
    </Alert>
  );
}

function AuthConfigurationStatus({ auth }: { auth: AuthProviderStatus }) {
  const missing = [
    auth.databaseConfigured ? undefined : "database",
    auth.googleConfigured ? undefined : "Google sign-in",
    auth.emailMagicLinkConfigured ? undefined : "email magic links",
  ].filter((entry): entry is string => entry !== undefined);

  if (missing.length === 0) {
    return null;
  }

  return (
    <Alert className="mt-5" variant="warning">
      <CircleAlert aria-hidden="true" />
      <AlertDescription>
        Not configured in this environment: {missing.join(", ")}.
      </AlertDescription>
    </Alert>
  );
}

type SvgIconProps = ComponentProps<"svg">;

function LucideSvg({ children, ...props }: SvgIconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      {children}
    </svg>
  );
}

function ChevronDown(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="m6 9 6 6 6-6" />
    </LucideSvg>
  );
}

function CircleAlert(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </LucideSvg>
  );
}

function KeyRound(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />
      <circle cx="16.5" cy="7.5" fill="currentColor" r=".5" />
    </LucideSvg>
  );
}

function MailCheck(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      <path d="m16 19 2 2 4-4" />
    </LucideSvg>
  );
}
