import type { ComponentProps, ReactNode } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { data, Form, Link, redirect, useActionData } from "react-router";

import { PublicShell } from "~/components/layout/public-shell/public-shell";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/components/ui/alert/alert";
import {
  Avatar,
  AvatarFallback,
} from "~/components/ui/avatar/avatar";
import { Button } from "~/components/ui/button/button";
import { Field, FieldError, FieldLabel } from "~/components/ui/field/field";
import { Input } from "~/components/ui/input/input";
import { Separator } from "~/components/ui/separator/separator";
import { getAuthProviderStatus } from "~/lib/config.server";
import { getCurrentSessionSummaryFromContext } from "~/features/auth/services/auth.service.server";
import { parseFormData } from "~/lib/zod-form";
import { submitWaitlistEntry } from "~/features/home/services/waitlist.service.server";
import { waitlistSubmissionSchema } from "~/features/home/validations/waitlist.validations";
import type { Route } from "./+types/home.route";

interface WaitlistActionData {
  waitlist:
    | {
        status: "submitted";
        message: string;
      }
    | {
        status: "rate_limited";
        message: string;
        retryAfterSeconds: number;
      }
    | {
        status: "invalid" | "disabled";
        message: string;
      };
}

export function loader({ context }: Route.LoaderArgs) {
  const session = getCurrentSessionSummaryFromContext(context);

  if (session.status === "authenticated") {
    return redirect(
      session.profileStatus === "complete" ? "/feed" : "/setup",
    );
  }

  return {
    databaseConfigured: getAuthProviderStatus().databaseConfigured,
  };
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

export async function action({ request }: Route.ActionArgs) {
  const auth = getAuthProviderStatus();

  if (!auth.databaseConfigured) {
    return data<WaitlistActionData>(
      {
        waitlist: {
          status: "disabled",
          message:
            "Request access is unavailable until the database is configured.",
        },
      },
      { status: 503 },
    );
  }

  const formData = await request.formData();
  const parsed = parseFormData(waitlistSubmissionSchema, formData);

  if (!parsed.ok) {
    return data<WaitlistActionData>(
      {
        waitlist: {
          status: "invalid",
          message: "Enter a valid email address.",
        },
      },
      { status: 400 },
    );
  }

  const waitlist = await submitWaitlistEntry({
    email: parsed.value.email,
    request,
  });

  return data<WaitlistActionData>(
    { waitlist },
    { status: waitlist.status === "rate_limited" ? 429 : 200 },
  );
}

export function meta() {
  return [{ title: "Asides" }];
}

export default function HomeRoute({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();

  return (
    <PublicShell>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 pb-0 sm:gap-10 sm:pb-2">
        <section className="grid grid-cols-1 gap-6 pb-0 pt-1 sm:gap-8 sm:pb-1 sm:pt-2 lg:grid-cols-[minmax(0,1.05fr)_minmax(340px,0.95fr)] lg:items-center lg:gap-12 lg:py-2">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="flex flex-col gap-4">
              <h1 className="max-w-xl font-serif text-4xl font-semibold leading-[1.08] tracking-[-0.025em] text-foreground sm:text-5xl">
                One link for people to ask you anything
              </h1>
              <p className="max-w-lg text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
                Share your profile link anywhere. Questions arrive in a private
                inbox, and only the answers you publish become public threads.
              </p>
            </div>
            <WaitlistForm
              disabled={!loaderData.databaseConfigured}
              result={actionData?.waitlist}
            />
          </div>

          <HeroDemo />
        </section>

        <HowItWorks />

        <TrustPoints />

        <ClosingCallToAction />
      </div>
    </PublicShell>
  );
}

function WaitlistForm({
  disabled,
  result,
}: {
  disabled: boolean;
  result: WaitlistActionData["waitlist"] | undefined;
}) {
  const submitted = result?.status === "submitted";
  const errorMessage =
    result !== undefined && result.status !== "submitted"
      ? result.message
      : undefined;

  return (
    <Form
      aria-label="Request beta access"
      className="flex max-w-lg flex-col gap-3"
      id="request-access"
      method="post"
    >
      {submitted ? (
        <Alert variant="success">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>You&apos;re on the list</AlertTitle>
          <AlertDescription>
            Invites go out in batches — we&apos;ll email you when yours is
            ready.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <Field data-disabled={disabled ? true : undefined}>
            <FieldLabel className="sr-only" htmlFor="waitlist-email">
              Email
            </FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                aria-describedby="waitlist-note waitlist-error"
                aria-invalid={errorMessage !== undefined || undefined}
                autoComplete="email"
                className="h-11 sm:flex-1"
                disabled={disabled}
                id="waitlist-email"
                inputMode="email"
                name="email"
                placeholder="you@example.com"
                required
                type="email"
              />
              <PendingButton
                className="h-11 px-6"
                disabled={disabled}
                pendingText="Requesting…"
                type="submit"
              >
                Request an invite
                <ArrowRight data-icon="inline-end" />
              </PendingButton>
            </div>
            <FieldError id="waitlist-error" message={errorMessage} />
          </Field>
          {disabled ? (
            <Alert variant="warning">
              <AlertDescription>
                Access requests are temporarily unavailable.
              </AlertDescription>
            </Alert>
          ) : null}
        </>
      )}
      <p className="text-sm leading-6 text-muted-foreground" id="waitlist-note">
        Invites are reviewed in batches — joining the waitlist doesn&apos;t
        create an account.{" "}
        <Link
          className="font-semibold text-primary underline-offset-4 hover:underline"
          to="/login"
        >
          Have an invite? Sign in
        </Link>
      </p>
    </Form>
  );
}

function HeroDemo() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto w-full min-w-0 max-w-[30rem] rounded-2xl border bg-surface/80 p-3.5 sm:p-5"
    >
      <div className="flex flex-col gap-3">
        <article className="rounded-xl border bg-card p-4 text-card-foreground shadow-card sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Avatar className="size-7 border bg-surface sm:size-8">
                <AvatarFallback className="bg-surface text-xs font-medium text-muted-foreground">
                  ?
                </AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium text-foreground">
                Anonymous
              </span>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[11px] text-muted-foreground sm:gap-1.5 sm:text-xs">
              <EyeOff aria-hidden="true" className="size-3.5" />
              Only you see this
            </span>
          </div>
          <p className="mt-3 border-t border-dashed pt-3 font-serif text-lg font-semibold italic leading-7 text-foreground">
            &ldquo;What changed your mind recently?&rdquo;
          </p>
        </article>

        <div className="flex items-center gap-3 px-2">
          <Separator className="flex-1" />
          <span className="font-mono text-xs font-medium text-primary">
            Published to profile
          </span>
          <Separator className="flex-1" />
        </div>

        <article className="rounded-xl border border-primary/25 bg-card p-4 text-card-foreground shadow-card sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar className="size-8 border bg-secondary">
                <AvatarFallback className="text-xs font-semibold text-primary">
                  M
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 leading-tight">
                <p className="text-sm font-semibold text-foreground">
                  Maya Chen
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  @mayachen
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-md border bg-surface px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
              Public thread
            </span>
          </div>
          <p className="mt-3 text-sm leading-7 text-foreground/85">
            I used to think a bigger audience meant better questions. A smaller
            room, where people ask because they actually want the answer,
            changed that.
          </p>
          <div className="mt-4 flex items-center gap-4 border-t border-dashed pt-3 font-mono text-xs font-medium tabular-nums text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <Heart aria-hidden="true" className="size-3.5 text-primary" />
              128
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle aria-hidden="true" className="size-3.5" />4
              follow-ups
            </span>
          </div>
        </article>
      </div>
    </div>
  );
}

const howItWorksSteps = [
  {
    number: "01",
    title: "Share your link",
    description:
      "Put your profile link wherever people already follow you. Anyone can ask — no account needed.",
  },
  {
    number: "02",
    title: "Answer in private",
    description:
      "New questions land in an inbox only you can see. Skip, filter, or block anything you don't want.",
  },
  {
    number: "03",
    title: "Publish the best",
    description:
      "Turn an answer into a public thread when it's worth reading. Readers can like it and ask follow-ups.",
  },
] as const;

function HowItWorks() {
  return (
    <section
      aria-labelledby="how-it-works-heading"
      className="flex flex-col gap-5 border-t pt-7 sm:gap-7 sm:pt-9"
    >
      <div className="flex max-w-2xl flex-col gap-2">
        <h2
          className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-4xl"
          id="how-it-works-heading"
        >
          Questions in private, answers on your terms
        </h2>
        <p className="text-base leading-7 text-muted-foreground">
          There is no discovery feed and no pressure to perform. Your profile
          grows from the answers you choose to share.
        </p>
      </div>
      <ol className="grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-8">
        {howItWorksSteps.map((step) => (
          <li className="flex flex-col gap-2 border-t pt-4" key={step.title}>
            <span className="font-mono text-xs font-medium tabular-nums text-primary">
              {step.number}
            </span>
            <h3 className="text-base font-semibold text-foreground">
              {step.title}
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              {step.description}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const trustPoints = [
  {
    title: "You control what's public",
    description:
      "Nothing appears on your profile until you decide to publish it. Drafts and skipped questions stay private.",
    icon: <CircleCheck aria-hidden="true" />,
  },
  {
    title: "Anonymous, with accountability",
    description:
      "Askers are anonymous to you and to readers — never to the platform. Abuse is traceable and actionable.",
    icon: <EyeOff aria-hidden="true" />,
  },
  {
    title: "Safety tools built in",
    description:
      "Block senders, filter unwanted questions, and report abuse without leaving your inbox.",
    icon: <Flag aria-hidden="true" />,
  },
] as const;

function TrustPoints() {
  return (
    <section
      aria-labelledby="trust-heading"
      className="grid grid-cols-1 gap-5 rounded-2xl border bg-card p-4 shadow-card sm:gap-6 sm:p-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10"
    >
      <div className="flex flex-col gap-3">
        <h2
          className="font-serif text-2xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-3xl"
          id="trust-heading"
        >
          Built to feel safe to ask, and safe to answer
        </h2>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">
          Privacy defaults protect both sides of a conversation without giving
          up moderation controls.
        </p>
      </div>
      <div className="divide-y">
        {trustPoints.map((point) => (
          <TrustPoint key={point.title} {...point} />
        ))}
      </div>
    </section>
  );
}

function TrustPoint({
  description,
  icon,
  title,
}: {
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <div className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-surface text-primary [&_svg]:size-4">
        {icon}
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

function ClosingCallToAction() {
  return (
    <section
      aria-labelledby="closing-cta-heading"
      className="flex flex-col items-center gap-3.5 border-t pt-7 text-center sm:gap-4 sm:pt-9"
    >
      <h2
        className="max-w-xl font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-4xl"
        id="closing-cta-heading"
      >
        Open your own question inbox
      </h2>
      <p className="max-w-md text-base leading-7 text-muted-foreground">
        Request an invite, claim your username, and share one link.
      </p>
      <div className="mt-1 flex w-full max-w-xs flex-col gap-2.5 sm:w-auto sm:max-w-none sm:flex-row sm:gap-3">
        <Button asChild className="px-6" size="lg">
          <a href="#request-access">
            Request an invite
            <ArrowRight data-icon="inline-end" />
          </a>
        </Button>
        <Button asChild className="px-6" size="lg" variant="outline">
          <Link to="/login">Sign in</Link>
        </Button>
      </div>
    </section>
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

function ArrowRight(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </LucideSvg>
  );
}

function CircleCheck(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m16 9-5.5 5.5L8 12" />
    </LucideSvg>
  );
}

function EyeOff(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </LucideSvg>
  );
}

function Flag(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528" />
    </LucideSvg>
  );
}

function Heart(props: SvgIconProps) {
  return (
    <LucideSvg {...props}>
      <path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />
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
