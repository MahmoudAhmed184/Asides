import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

const host = "127.0.0.1";
const port = Number(process.env.GEMINI_MOCK_PORT ?? "5174");

const questions = {
  english: [
    "What recent idea changed how you approach your work?",
    "Which skill would you most like to strengthen this month?",
    "What small experiment are you excited to try next?",
    "What habit has saved you the most time lately?",
    "Which book or talk stayed with you this year?",
    "What trade-off are you thinking through right now?",
    "What advice would you give yourself from a year ago?",
    "Which project taught you the clearest lesson recently?",
    "What question do you wish more friends asked you?",
    "What goal feels worth your quiet focus next quarter?",
  ],
  modern_standard_arabic: [
    "ما الفكرة التي غيّرت نظرتك إلى عملك مؤخراً؟",
    "ما المهارة التي ترغب في تطويرها أكثر هذا الشهر؟",
    "ما التجربة الصغيرة التي تتطلع إلى خوضها قريباً؟",
    "كيف توازن بين التركيز العميق والمهام اليومية المتكررة؟",
    "ما العادة التي منحتك أكبر قدر من الهدوء مؤخراً؟",
    "ما الدرس الذي تعلمته من آخر تحدٍ خضته في عملك؟",
    "ما الهدف الذي ينبغي أن تمنحه أولوية خلال الأشهر القادمة؟",
    "كيف تختار المهارات التي تستحق منك وقتاً أطول للتعلم؟",
    "ما الكتاب أو المقال الذي ترك أثراً واضحاً في تفكيرك؟",
    "ماذا سوف تغيّر في أسلوب عملك لو بدأت من البداية؟",
  ],
  egyptian_arabic: [
    "إيه الفكرة اللي غيّرت طريقتك في الشغل مؤخراً؟",
    "إيه المهارة اللي حابب تطورها أكتر الشهر ده؟",
    "إيه التجربة الصغيرة اللي متحمس تعملها قريب؟",
    "إزاي بتفصل بين ضغط الشغل ووقتك الشخصي دلوقتي؟",
    "إيه أكتر عادة فرقت معاك وريّحت يومك الفترة دي؟",
    "ليه بتفضل تبدأ يومك بالطريقة دي قبل أي حاجة؟",
    "إيه القرار اللي أخدته مؤخراً وحسيت إنه كان صح أوي؟",
    "إزاي بتتعامل مع الأيام اللي مفيهاش حماس للشغل؟",
    "إيه الحاجة اللي نفسك تتعلمها السنة دي على مهلك؟",
    "فين بتلاقي أكتر إلهام لأفكارك لما تحب تكتب؟",
  ],
} as const;

const ALLOWED_THINKING_LEVELS = new Set(["LOW", "MINIMAL"]);

const server = createServer((request, response) => {
  void handleRequest(request, response).catch(() => {
    if (!response.headersSent) {
      sendJson(response, 500, { error: { code: 500 } });
    } else {
      response.end();
    }
  });
});

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(request.url ?? "/", `http://${host}:${String(port)}`);

  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (!url.pathname.startsWith("/v1/models/")) {
    sendJson(response, 404, {
      error: { code: 404, message: "Not found.", status: "NOT_FOUND" },
    });
    return;
  }

  const apiKey = getApiKeyHeader(request);
  if (apiKey === undefined) {
    sendInvalidApiKey(response);
    return;
  }

  const trigger = resolveMockTrigger(request, apiKey);
  const modelName = extractModelName(url.pathname);

  if (trigger === "invalid_key") {
    sendInvalidApiKey(response);
    return;
  }

  if (trigger === "quota") {
    sendJson(response, 429, {
      error: {
        code: 429,
        message: "Quota exceeded.",
        status: "RESOURCE_EXHAUSTED",
      },
    });
    return;
  }

  if (
    trigger === "model_not_found" ||
    (trigger === "fallback_primary_404" && modelName !== "gemini-3.6-flash")
  ) {
    sendJson(response, 404, {
      error: {
        code: 404,
        message: `Model ${modelName} is not found.`,
        status: "NOT_FOUND",
      },
    });
    return;
  }

  if (request.method === "GET") {
    sendJson(response, 200, {
      name: `models/${modelName}`,
      supportedGenerationMethods: ["generateContent"],
    });
    return;
  }

  if (
    request.method === "POST" &&
    url.pathname.endsWith(":generateContent")
  ) {
    const body = await readRequestBody(request);
    const validationError = validateGenerateContentBody(body);

    if (validationError !== undefined) {
      sendJson(response, 400, {
        error: {
          code: 400,
          message: validationError,
          status: "INVALID_ARGUMENT",
        },
      });
      return;
    }

    if (trigger === "safety") {
      sendJson(response, 200, {
        promptFeedback: { blockReason: "SAFETY" },
      });
      return;
    }

    const language = getPromptLanguage(body);
    const requestedCount = getRequestedCount(body);
    const pool = questions[language];
    const generated = pool.slice(0, requestedCount);

    sendJson(response, 200, {
      candidates: [
        {
          content: {
            role: "model",
            parts: [
              {
                text: JSON.stringify({
                  questions: generated.map((text) => ({ text })),
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
      usageMetadata: {
        promptTokenCount: 40,
        candidatesTokenCount: 24,
        thoughtsTokenCount: 12,
        totalTokenCount: 76,
      },
    });
    return;
  }

  sendJson(response, 404, {
    error: { code: 404, message: "Not found.", status: "NOT_FOUND" },
  });
}

server.listen(port, host);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

function sendJson(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

function sendInvalidApiKey(response: ServerResponse) {
  sendJson(response, 400, {
    error: {
      code: 400,
      message: "API key not valid. Please pass a valid API key.",
      status: "INVALID_ARGUMENT",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.ErrorInfo",
          reason: "API_KEY_INVALID",
          domain: "googleapis.com",
        },
      ],
    },
  });
}

function getApiKeyHeader(request: IncomingMessage) {
  const value = request.headers["x-goog-api-key"];
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }

  return value.trim();
}

function resolveMockTrigger(request: IncomingMessage, apiKey: string) {
  const headerMode = request.headers["x-gemini-mock-mode"];
  if (typeof headerMode === "string" && headerMode.length > 0) {
    return headerMode;
  }

  if (apiKey === "invalid-key") return "invalid_key";
  if (apiKey === "fallback-404-key") return "fallback_primary_404";
  if (apiKey === "quota-key") return "quota";
  if (apiKey === "safety-key") return "safety";

  return "ok";
}

function extractModelName(pathname: string) {
  const afterModels = pathname.slice("/v1/models/".length);
  const colonIndex = afterModels.indexOf(":");
  return colonIndex === -1 ? afterModels : afterModels.slice(0, colonIndex);
}

async function readRequestBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Uint8Array[] = [];

  for await (const chunk of request) {
    if (typeof chunk === "string" || chunk instanceof Uint8Array) {
      chunks.push(Buffer.from(chunk));
    }
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

function validateGenerateContentBody(body: unknown): string | undefined {
  if (!isRecord(body)) {
    return "Request body must be a JSON object.";
  }

  const systemText = getSystemInstructionText(body);
  if (systemText === undefined || systemText.trim().length === 0) {
    return "systemInstruction is required.";
  }

  if (!Array.isArray(body.safetySettings) || body.safetySettings.length !== 4) {
    return "safetySettings must include 4 categories.";
  }

  const config = body.generationConfig;
  if (!isRecord(config)) {
    return "generationConfig is required.";
  }

  if (config.responseMimeType !== "application/json") {
    return "generationConfig.responseMimeType must be application/json.";
  }

  if (!isRecord(config.responseJsonSchema)) {
    return "generationConfig.responseJsonSchema is required.";
  }

  const thinkingLevel = isRecord(config.thinkingConfig)
    ? config.thinkingConfig.thinkingLevel
    : undefined;
  if (
    typeof thinkingLevel !== "string" ||
    !ALLOWED_THINKING_LEVELS.has(thinkingLevel)
  ) {
    return "generationConfig.thinkingConfig.thinkingLevel must be LOW or MINIMAL.";
  }

  return undefined;
}

function getSystemInstructionText(body: unknown): string | undefined {
  if (!isRecord(body) || !isRecord(body.systemInstruction)) {
    return undefined;
  }

  const parts = body.systemInstruction.parts;
  if (!Array.isArray(parts)) {
    return undefined;
  }

  const texts = parts
    .filter((part): part is Record<string, unknown> => isRecord(part))
    .map((part) => part.text)
    .filter((text): text is string => typeof text === "string");

  return texts.length > 0 ? texts.join("\n") : undefined;
}

function getPromptLanguage(body: unknown): keyof typeof questions {
  const instructionText = getSystemInstructionText(body) ?? "";
  const match =
    /Selected language:\s*(egyptian_arabic|modern_standard_arabic|english)\b/u.exec(
      instructionText,
    );

  if (match?.[1] === "modern_standard_arabic") {
    return "modern_standard_arabic";
  }

  if (match?.[1] === "egyptian_arabic") {
    return "egyptian_arabic";
  }

  return "english";
}

function getRequestedCount(body: unknown): number {
  if (isRecord(body) && isRecord(body.generationConfig)) {
    const schema = body.generationConfig.responseJsonSchema;
    if (
      isRecord(schema) &&
      isRecord(schema.properties) &&
      isRecord(schema.properties.questions) &&
      typeof schema.properties.questions.minItems === "number"
    ) {
      return clampCount(schema.properties.questions.minItems);
    }
  }

  const instructionText = getSystemInstructionText(body) ?? "";
  const match = /Requested count:\s*(\d+)/u.exec(instructionText);
  if (match?.[1] !== undefined) {
    return clampCount(Number(match[1]));
  }

  return 3;
}

function clampCount(count: number) {
  if (!Number.isInteger(count) || count < 1) {
    return 3;
  }

  return Math.min(count, 10);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
