import type { ComponentProps, ReactNode } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { data, Link, redirect, useActionData } from "react-router";

import type { Route } from "./+types/login.route";
import { PublicShell } from "~/components/layout/public-shell/public-shell";
import { Button } from "~/components/ui/button/button";
import { getAuthProviderStatus } from "~/lib/config.server";
import { getFormString, parseFormData } from "~/lib/zod-form";
import { auth, getCurrentSessionSummaryFromContext } from "~/features/auth/services/auth.service.server";
import {
  getPostAuthRedirectPath,
} from "~/features/auth/services/post-auth-redirect.service.server";
import {
  clearTemporaryInviteCookieHeader,
  validateInviteCodeForSignIn,
} from "~/features/auth/services/invite.service.server";
import { magicLinkRequestSchema } from "~/features/auth/validations/magic-link.validations";
import { checkGoogleSignInRateLimit } from "~/features/auth/services/google-sign-in-rate-limit.server";
import { checkMagicLinkRateLimit } from "~/features/auth/services/magic-link-rate-limit.server";
import { checkInviteValidationRateLimit } from "~/features/auth/services/invite-validation-rate-limit.server";
import { LoginPanel, type LoginActionData } from "~/features/auth/components/login-panel";

type LoginIntent = "google" | "magic-link";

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
  const intent = getLoginIntent(formData);

  if (intent === undefined) {
    return data<LoginActionData>(
      {
        login: {
          status: "auth_error",
          message: "Choose a sign-in method and try again.",
        },
      },
      { status: 400 },
    );
  }

  if (!authStatus.databaseConfigured) {
    return providerDisabledResponse(clearTemporaryInviteCookieHeader());
  }

  const inviteRateLimit = await checkInviteValidationRateLimit({
    inviteCode: getFormString(formData, "inviteCode"),
    request,
  });

  if (!inviteRateLimit.allowed) {
    return rateLimitedResponse({
      inviteCookieHeader: clearTemporaryInviteCookieHeader(),
      message: "Too many sign-in attempts. Try again later.",
      retryAfterSeconds: inviteRateLimit.retryAfterSeconds,
    });
  }

  const inviteCookie = await getInviteCookieHeader(formData);

  if (inviteCookie.status === "invalid") {
    return data<LoginActionData>(
      {
        login: {
          status: "invalid_invite",
          message:
            "Enter a valid unused invite code, or leave it blank for an existing account.",
        },
      },
      {
        status: 400,
        headers: getHeadersWithInviteCookie(clearTemporaryInviteCookieHeader()),
      },
    );
  }

  if (intent === "google") {
    return startGoogleSignIn({
      authStatus,
      inviteCookieHeader: inviteCookie.cookieHeader,
      request,
    });
  }

  return sendMagicLinkSignIn({
    authStatus,
    formData,
    inviteCookieHeader: inviteCookie.cookieHeader,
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

function getLoginIntent(formData: FormData): LoginIntent | undefined {
  const intent = getFormString(formData, "intent");

  if (intent === "google" || intent === "magic-link") {
    return intent;
  }

  return undefined;
}

async function getInviteCookieHeader(formData: FormData) {
  const inviteCode = getFormString(formData, "inviteCode");

  if (inviteCode === undefined) {
    return {
      status: "empty" as const,
      cookieHeader: clearTemporaryInviteCookieHeader(),
    };
  }

  const validation = await validateInviteCodeForSignIn(inviteCode);

  if (validation.status === "invalid") {
    return {
      status: "invalid" as const,
    };
  }

  return {
    status: "valid" as const,
    cookieHeader: validation.cookieHeader,
  };
}

async function startGoogleSignIn({
  authStatus,
  inviteCookieHeader,
  request,
}: {
  authStatus: ReturnType<typeof getAuthProviderStatus>;
  inviteCookieHeader: string;
  request: Request;
}) {
  if (!authStatus.databaseConfigured || !authStatus.googleConfigured) {
    return providerDisabledResponse(inviteCookieHeader);
  }

  const rateLimitDecision = await checkGoogleSignInRateLimit({ request });

  if (!rateLimitDecision.allowed) {
    return rateLimitedResponse({
      inviteCookieHeader,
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
      return genericAuthErrorResponse(inviteCookieHeader);
    }

    return redirect(authResponse.response.url, {
      headers: mergeHeaders(
        authResponse.headers,
        getHeadersWithInviteCookie(inviteCookieHeader),
      ),
    });
  } catch {
    return genericAuthErrorResponse(inviteCookieHeader);
  }
}

async function sendMagicLinkSignIn({
  authStatus,
  formData,
  inviteCookieHeader,
  request,
}: {
  authStatus: ReturnType<typeof getAuthProviderStatus>;
  formData: FormData;
  inviteCookieHeader: string;
  request: Request;
}) {
  if (!authStatus.databaseConfigured || !authStatus.emailMagicLinkConfigured) {
    return providerDisabledResponse(inviteCookieHeader);
  }

  const parsed = parseFormData(magicLinkRequestSchema, formData);

  if (!parsed.ok) {
    return data<LoginActionData>(
      {
        login: {
          status: "invalid_email",
          message: "Enter a valid email address.",
        },
      },
      {
        status: 400,
        headers: getHeadersWithInviteCookie(inviteCookieHeader),
      },
    );
  }

  const rateLimitDecision = await checkMagicLinkRateLimit({
    email: parsed.value.email,
    request,
  });

  if (!rateLimitDecision.allowed) {
    return rateLimitedResponse({
      inviteCookieHeader,
      message: "Too many magic-link requests. Try again later.",
      retryAfterSeconds: rateLimitDecision.retryAfterSeconds,
    });
  }

  try {
    const authResponse = await auth.api.signInMagicLink({
      body: {
        email: parsed.value.email,
        callbackURL: getPostAuthRedirectPath(),
        newUserCallbackURL: getPostAuthRedirectPath(),
        errorCallbackURL: "/login",
      },
      headers: request.headers,
      returnHeaders: true,
    });

    return data<LoginActionData>(
      {
        login: {
          status: "magic_link_sent",
          message:
            "If this email can sign in, a magic link has been sent. New accounts still require an unused invite.",
        },
      },
      {
        headers: mergeHeaders(
          authResponse.headers,
          getHeadersWithInviteCookie(inviteCookieHeader),
        ),
      },
    );
  } catch {
    return genericAuthErrorResponse(inviteCookieHeader);
  }
}

function rateLimitedResponse({
  inviteCookieHeader,
  message,
  retryAfterSeconds,
}: {
  inviteCookieHeader: string;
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
    {
      status: 429,
      headers: getHeadersWithInviteCookie(inviteCookieHeader),
    },
  );
}

function providerDisabledResponse(inviteCookieHeader: string) {
  return data<LoginActionData>(
    {
      login: {
        status: "provider_disabled",
        message: "This sign-in method is not configured yet.",
      },
    },
    {
      status: 503,
      headers: getHeadersWithInviteCookie(inviteCookieHeader),
    },
  );
}

function genericAuthErrorResponse(inviteCookieHeader: string) {
  return data<LoginActionData>(
    {
      login: {
        status: "auth_error",
        message: "Sign-in could not be started. Try again later.",
      },
    },
    {
      status: 502,
      headers: getHeadersWithInviteCookie(inviteCookieHeader),
    },
  );
}

function getHeadersWithInviteCookie(inviteCookieHeader: string) {
  const headers = new Headers();
  headers.append("Set-Cookie", inviteCookieHeader);
  return headers;
}

function mergeHeaders(...headersToMerge: Headers[]) {
  const headers = new Headers();

  for (const nextHeaders of headersToMerge) {
    nextHeaders.forEach((value, key) => {
      headers.append(key, value);
    });
  }

  return headers;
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
