import type { ComponentProps, ReactNode } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { data, Link, redirect, useActionData } from "react-router";

import type { Route } from "./+types/login.route";
import { PublicShell } from "~/components/layout/public-shell/public-shell";
import { Button } from "~/components/ui/button/button";
import { getAuthProviderStatus } from "~/lib/config.server";
import { getFormString } from "~/lib/zod-form";
import { auth, getCurrentSessionSummaryFromContext } from "~/features/auth/services/auth.service.server";
import {
  getPostAuthRedirectPath,
} from "~/features/auth/services/post-auth-redirect.service.server";
import { checkGoogleSignInRateLimit } from "~/features/auth/services/google-sign-in-rate-limit.server";
import { LoginPanel, type LoginActionData } from "~/features/auth/components/login-panel";

export function loader({ context }: Route.LoaderArgs) {
  const session = getCurrentSessionSummaryFromContext(context);

  if (session.status === "authenticated") {
    return redirect(getPostAuthRedirectPath(session));
  }

  return {
    auth: getAuthProviderStatus(),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const authStatus = getAuthProviderStatus();
  const formData = await request.formData();

  if (getFormString(formData, "intent") !== "google") {
    return data<LoginActionData>(
      {
        login: {
          status: "auth_error",
          message: "Choose Google sign-in and try again.",
        },
      },
      { status: 400 },
    );
  }

  return startGoogleSignIn({
    authStatus,
    request,
  });
}

export function meta() {
  return [{ title: "Log in | Asides" }];
}

export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate,
  formMethod,
}: ShouldRevalidateFunctionArgs) {
  if (
    formMethod === undefined ||
    (actionStatus !== undefined && actionStatus >= 400)
  ) {
    return false;
  }

  return defaultShouldRevalidate;
}

export default function LoginRoute({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();

  return (
    <PublicShell showSessionEntry={false}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 sm:gap-6">
        <Button asChild className="-ml-3.5 w-fit" size="sm" variant="ghost">
          <Link to="/">
            <ArrowLeft data-icon="inline-start" />
            Back to home
          </Link>
        </Button>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(380px,1fr)] lg:items-start lg:gap-14">
          <section className="flex min-w-0 flex-col gap-3 sm:gap-5 lg:pt-6">
            <h1 className="max-w-md font-serif text-3xl font-semibold leading-[1.12] tracking-[-0.02em] text-foreground sm:text-4xl">
              Your questions are waiting
            </h1>
            <p className="max-w-md text-base leading-7 text-muted-foreground">
              Sign in to review your inbox, keep drafts moving, and publish the
              threads worth reading.
            </p>
            <ul className="hidden flex-col gap-4 border-t pt-6 sm:flex">
              <SignInReason icon={<Inbox aria-hidden="true" />}>
                New questions land in a private inbox only you can see.
              </SignInReason>
              <SignInReason icon={<MessageCircle aria-hidden="true" />}>
                Drafts stay private until you choose to publish.
              </SignInReason>
              <SignInReason icon={<ShieldCheck aria-hidden="true" />}>
                Blocking, filtering, and reporting are one tap away.
              </SignInReason>
            </ul>
          </section>

          <LoginPanel auth={loaderData.auth} result={actionData?.login} />
        </div>
      </div>
    </PublicShell>
  );
}

function SignInReason({
  children,
  icon,
}: {
  children: ReactNode;
  icon: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 text-sm leading-6 text-muted-foreground">
      <span className="mt-1 flex size-5 shrink-0 items-center justify-center text-primary [&_svg]:size-4">
        {icon}
      </span>
      <span>{children}</span>
    </li>
  );
}

async function startGoogleSignIn({
  authStatus,
  request,
}: {
  authStatus: ReturnType<typeof getAuthProviderStatus>;
  request: Request;
}) {
  if (!authStatus.databaseConfigured || !authStatus.googleConfigured) {
    return providerDisabledResponse();
  }

  const rateLimitDecision = await checkGoogleSignInRateLimit({ request });

  if (!rateLimitDecision.allowed) {
    return rateLimitedResponse({
      message: "Too many Google sign-in requests. Try again later.",
      retryAfterSeconds: rateLimitDecision.retryAfterSeconds,
    });
  }

  try {
    const authResponse = await auth.api.signInSocial({
      body: {
        provider: "google",
        callbackURL: getPostAuthRedirectPath(),
        newUserCallbackURL: getPostAuthRedirectPath(),
        errorCallbackURL: "/login",
      },
      headers: request.headers,
      returnHeaders: true,
    });

    if (authResponse.response.url === undefined) {
      return genericAuthErrorResponse();
    }

    return redirect(authResponse.response.url, {
      headers: authResponse.headers,
    });
  } catch {
    return genericAuthErrorResponse();
  }
}

function rateLimitedResponse({
  message,
  retryAfterSeconds,
}: {
  message: string;
  retryAfterSeconds: number;
}) {
  return data<LoginActionData>(
    {
      login: {
        status: "rate_limited",
        message,
        retryAfterSeconds,
      },
    },
    { status: 429 },
  );
}

function providerDisabledResponse() {
  return data<LoginActionData>(
    {
      login: {
        status: "provider_disabled",
        message: "Google sign-in is not configured yet.",
      },
    },
    { status: 503 },
  );
}

function genericAuthErrorResponse() {
  return data<LoginActionData>(
    {
      login: {
        status: "auth_error",
        message: "Sign-in could not be started. Try again later.",
      },
    },
    { status: 502 },
  );
}

type SvgIconProps = ComponentProps<"svg"> & { "data-icon"?: string };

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

function ArrowLeft(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </LucideSvg>
  );
}

function Inbox(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11" />
    </LucideSvg>
  );
}

function MessageCircle(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
    </LucideSvg>
  );
}

function ShieldCheck(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </LucideSvg>
  );
}
