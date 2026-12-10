import type { Route } from "./+types/dev-stream.route";

import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import {
  isDevNotificationStreamEnabled,
  subscribeDevNotificationSignals,
} from "~/features/notifications/services/realtime-publisher.server";

const KEEPALIVE_INTERVAL_MS = 25_000;

export function shouldRevalidate() {
  return false;
}

export function loader({ context, request }: Route.LoaderArgs) {
  if (!isDevNotificationStreamEnabled()) {
    return new Response(null, {
      headers: { "Cache-Control": "no-store" },
      status: 404,
    });
  }

  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const close = () => {
        if (closed) {
          return;
        }
        closed = true;
        cleanup?.();
        cleanup = undefined;

        try {
          controller.close();
        } catch {
          // Stream may already be closed by abort/cancel.
        }
      };

      const sendChunk = (chunk: string) => {
        if (closed) {
          return;
        }

        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };

      const unsubscribe = subscribeDevNotificationSignals(
        session.user.id,
        (signal) => {
          sendChunk(`event: notification\ndata: ${JSON.stringify(signal)}\n\n`);
        },
      );
      const keepalive = setInterval(() => {
        sendChunk(": keepalive\n\n");
      }, KEEPALIVE_INTERVAL_MS);

      const onAbort = () => {
        close();
      };

      request.signal.addEventListener("abort", onAbort, { once: true });

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
        request.signal.removeEventListener("abort", onAbort);
      };

      sendChunk(": connected\n\n");
    },
    cancel() {
      cleanup?.();
      cleanup = undefined;
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "private, no-cache, no-transform",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
