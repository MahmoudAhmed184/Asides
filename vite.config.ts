import tailwindcss from "@tailwindcss/vite";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, type PluginOption } from "vite";

const serverOnlyDependencies = [
  "@better-auth/drizzle-adapter",
  "@better-auth/kysely-adapter",
  "@google/genai",
  "better-auth",
  "drizzle-orm",
  "kysely",
  "pg",
];

const reactVendorPattern =
  /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/;
const routerVendorPattern =
  /node_modules[\\/](?:react-router|@remix-run[\\/]route-pattern|cookie-es)[\\/]/;
const lucideIconsPattern = /node_modules[\\/]lucide-react[\\/]/;

const sharedUiDirectoryPrefixes = [
  "/app/components/ui/alert/",
  "/app/components/ui/avatar/",
  "/app/components/ui/badge/",
  "/app/components/ui/button/",
  "/app/components/ui/card/",
  "/app/components/ui/field/",
  "/app/components/ui/input/",
  "/app/components/ui/separator/",
  "/app/components/ui/textarea/",
  "/app/components/layout/",
  "/app/hooks/",
  "/node_modules/clsx/",
  "/node_modules/tailwind-merge/",
  "/node_modules/class-variance-authority/",
];

const sharedTinyFeatureModules = [
  "/app/db/schema/moderation-values.ts",
  "/app/features/app-shell/app-shell-route.ts",
  "/app/features/profile-setup/username-policy.ts",
  "/app/features/profiles/avatar-url.ts",
];

function isSharedUiHelper(id: string): boolean {
  const normalized = id.replaceAll("\\", "/");
  if (sharedUiDirectoryPrefixes.some((prefix) => normalized.includes(prefix))) {
    return true;
  }
  if (
    normalized.includes("/app/components/shared/") &&
    !normalized.includes("/app/components/shared/action-toast/") &&
    !normalized.includes("/app/components/shared/identity-switch/")
  ) {
    return true;
  }
  if (
    normalized.includes("/app/lib/") &&
    !normalized.includes("/app/lib/zod-form.")
  ) {
    return true;
  }
  return sharedTinyFeatureModules.some((suffix) => normalized.endsWith(suffix));
}

const colorMixSupportsPrefix = /^\s*color\s*:\s*color-mix\(/;

function skipWhitespace(css: string, pos: number): number {
  while (pos < css.length && /\s/.test(css.charAt(pos))) {
    pos++;
  }
  return pos;
}

function unwrapColorMixSupports(css: string): string {
  const token = "@supports";
  let result = "";
  let cursor = 0;

  while (cursor < css.length) {
    const start = css.indexOf(token, cursor);
    if (start === -1) {
      result += css.slice(cursor);
      break;
    }

    let pos = skipWhitespace(css, start + token.length);
    if (css[pos] !== "(") {
      result += css.slice(cursor, pos);
      cursor = pos;
      continue;
    }

    // Parse balanced condition (...)
    const condStart = pos + 1;
    let parenDepth = 1;
    pos++;
    while (pos < css.length && parenDepth > 0) {
      const ch = css[pos];
      if (ch === "(") parenDepth++;
      else if (ch === ")") parenDepth--;
      pos++;
    }
    if (parenDepth !== 0) {
      result += css.slice(cursor);
      break;
    }
    const condition = css.slice(condStart, pos - 1);

    pos = skipWhitespace(css, pos);
    if (!colorMixSupportsPrefix.test(condition) || css[pos] !== "{") {
      result += css.slice(cursor, pos);
      cursor = pos;
      continue;
    }

    // Parse balanced block {...}
    const blockStart = pos + 1;
    let braceDepth = 1;
    pos++;
    while (pos < css.length && braceDepth > 0) {
      const ch = css[pos];
      if (ch === '"' || ch === "'") {
        const quote = ch;
        pos++;
        while (pos < css.length) {
          if (css[pos] === "\\") {
            pos += 2;
            continue;
          }
          if (css[pos] === quote) {
            pos++;
            break;
          }
          pos++;
        }
        continue;
      }
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth--;
      pos++;
    }
    if (braceDepth !== 0) {
      result += css.slice(cursor);
      break;
    }

    result += css.slice(cursor, start);
    result += unwrapColorMixSupports(css.slice(blockStart, pos - 1));
    cursor = pos;
  }

  return result;
}

function stripColorMixSupportsPlugin(): PluginOption {
  return {
    name: "askora:strip-color-mix-supports",
    apply: "build",
    transform(code, id) {
      if (!/\.css(?:\?.*)?$/.test(id) || !code.includes("@supports")) {
        return null;
      }
      const transformed = unwrapColorMixSupports(code);
      if (transformed === code) {
        return null;
      }
      return { code: transformed, map: null };
    },
  };
}

function clientProductionConditionsPlugin(): PluginOption {
  return {
    name: "askora:client-production-conditions",
    apply: "build",
    configResolved(resolvedConfig) {
      const clientResolve = resolvedConfig.environments.client?.resolve;
      if (clientResolve) {
        clientResolve.conditions = clientResolve.conditions.map((condition) =>
          condition === "development|production" ? "production" : condition,
        );
      }
    },
  };
}

export default defineConfig(({ command, isSsrBuild }) => {
  const isClientBuild = command === "build" && !isSsrBuild;

  return {
    build: {
      cssMinify: "lightningcss",
      cssTarget: ["chrome111", "safari16.4", "firefox113"],
    },
    ...(isClientBuild
      ? {
          environments: {
            client: {
              define: {
                "process.env.NODE_ENV": JSON.stringify("production"),
                "global.process.env.NODE_ENV": JSON.stringify("production"),
                "globalThis.process.env.NODE_ENV": JSON.stringify("production"),
              },
              build: {
                rolldownOptions: {
                  output: {
                    codeSplitting: {
                      groups: [
                        {
                          name: "react-vendor",
                          test: reactVendorPattern,
                          minShareCount: 2,
                          priority: 40,
                        },
                        {
                          name: "router-vendor",
                          test: routerVendorPattern,
                          minShareCount: 2,
                          priority: 30,
                        },
                        {
                          name: "lucide-icons",
                          test: lucideIconsPattern,
                          minShareCount: 2,
                          priority: 20,
                        },
                        {
                          name: "ui-shared",
                          test: isSharedUiHelper,
                          minShareCount: 2,
                          priority: 10,
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
        }
      : {}),
    optimizeDeps: {
      exclude: serverOnlyDependencies,
    },
    plugins: [
      tailwindcss(),
      stripColorMixSupportsPlugin(),
      reactRouter(),
      ...(isClientBuild ? [clientProductionConditionsPlugin()] : []),
    ],
    resolve: {
      tsconfigPaths: true,
    },
  };
});
