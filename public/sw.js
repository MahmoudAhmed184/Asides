self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  const payload = parsePushPayload(event.data);
  const title = payload.title;
  const options = {
    body: payload.body,
    icon: payload.icon,
    badge: "/icon-192.png",
    data: { navigate: payload.navigate },
  };

  const tasks = [self.registration.showNotification(title, options)];

  if (
    payload.appBadge !== undefined &&
    typeof self.navigator !== "undefined" &&
    "setAppBadge" in self.navigator &&
    typeof self.navigator.setAppBadge === "function"
  ) {
    tasks.push(
      Promise.resolve(self.navigator.setAppBadge(payload.appBadge)).catch(
        () => undefined,
      ),
    );
  }

  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = resolveSameOriginUrl(
    event.notification.data && event.notification.data.navigate,
    "/notifications",
  );

  event.waitUntil(focusOrOpenWindow(targetUrl));
});

function parsePushPayload(data) {
  let raw = null;

  try {
    raw = data ? data.json() : null;
  } catch {
    raw = null;
  }

  const notification =
    raw && typeof raw === "object" && raw.notification && typeof raw.notification === "object"
      ? raw.notification
      : {};

  const title =
    typeof notification.title === "string" && notification.title.trim().length > 0
      ? notification.title
      : "Asides";
  const body =
    typeof notification.body === "string" && notification.body.trim().length > 0
      ? notification.body
      : "You have a new notification.";
  const navigate = resolveSameOriginUrl(notification.navigate, "/notifications");
  const icon = resolveSameOriginUrl(notification.icon, "/icon-192.png");
  const parsedBadge =
    typeof notification.app_badge === "string" || typeof notification.app_badge === "number"
      ? Number.parseInt(String(notification.app_badge), 10)
      : Number.NaN;

  return {
    title,
    body,
    navigate,
    icon,
    appBadge: Number.isInteger(parsedBadge) && parsedBadge >= 0 ? parsedBadge : undefined,
  };
}

function resolveSameOriginUrl(rawPath, fallbackPath) {
  const origin = self.location.origin;

  if (typeof rawPath === "string" && rawPath.trim().length > 0) {
    try {
      const resolved = new URL(rawPath, origin);
      if (resolved.origin === origin) {
        return resolved.href;
      }
    } catch {
      // Fall back to default same-origin route below.
    }
  }

  return new URL(fallbackPath, origin).href;
}

async function focusOrOpenWindow(targetUrl) {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  for (const client of clients) {
    if (client.url === targetUrl && "focus" in client) {
      return client.focus();
    }
  }

  const firstClient = clients.find(
    (client) => client.url.startsWith(self.location.origin) && "focus" in client,
  );

  if (firstClient) {
    if ("navigate" in firstClient && typeof firstClient.navigate === "function") {
      try {
        await firstClient.navigate(targetUrl);
      } catch {
        // Focus even if navigate fails, or openWindow below.
      }
    }

    return firstClient.focus();
  }

  if (self.clients.openWindow) {
    return self.clients.openWindow(targetUrl);
  }

  return undefined;
}
