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
import type { AuthProviderStatus } from "~/lib/config.types";

export interface LoginActionData {
  login: {
    status: "auth_error" | "provider_disabled" | "rate_limited";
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

  return (
    <Card>
      <CardHeader className="gap-1.5 p-5 sm:gap-2 sm:p-7">
        <h2
          className="font-serif text-2xl font-semibold leading-tight tracking-[-0.015em]"
          data-slot="card-title"
        >
          Sign in to Asides
        </h2>
        <CardDescription>
          Sign in with your Google account to open your inbox or create a new
          profile.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0 sm:p-7 sm:pt-0">
        <LoginResultAlert result={result} />

        <Form method="post">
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
        </Form>

        <AuthConfigurationStatus auth={auth} />
      </CardContent>
      <CardFooter className="p-5 pt-0 sm:p-7 sm:pt-0">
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
      strokeWidth="1.65"
      viewBox="0 0 24 24"
      width="24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      {children}
    </svg>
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
