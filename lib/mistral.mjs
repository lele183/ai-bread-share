/** @param {NodeJS.ProcessEnv} env */
export function getMistralConfig(env) {
  const base = env.MISTRAL_API_BASE || "https://api.mistral.ai/v1";
  return {
    apiKey: env.MISTRAL_API_KEY,
    endpoint: `${base.replace(/\/+$/, "")}/chat/completions`,
    model: env.MISTRAL_MODEL || "deepseek-v4-1-flash-1017",
  };
}

/**
 * @param {ReturnType<typeof getMistralConfig>} config
 * @param {{ messages: { role: "system" | "user", content: string }[], maxTokens: number, jsonMode: boolean }} request
 */
export async function completeMistralChat(config, { messages, maxTokens, jsonMode }) {
  if (!config.apiKey) {
    throw new Error("MISTRAL_API_KEY not configured");
  }

  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      max_tokens: maxTokens,
      stream: false,
      ...(jsonMode && { response_format: { type: "json_object" } }),
    }),
  });

  if (!response.ok) {
    throw new Error(`Mistral API returned HTTP ${response.status}`);
  }

  /** @type {unknown} */
  const data = await response.json();
  const choices = isRecord(data) ? data.choices : undefined;
  /** @type {unknown} */
  const choice = Array.isArray(choices) ? choices[0] : undefined;
  if (!isRecord(choice)) {
    throw new Error("Mistral response did not contain a completion");
  }
  if (choice.finish_reason === "length") {
    throw new Error("Mistral response exceeded the completion token limit");
  }

  const text = isRecord(choice.message) ? readText(choice.message.content).trim() : "";
  if (!text) {
    throw new Error("Mistral response did not contain text");
  }

  const usage = isRecord(data) && isRecord(data.usage) ? data.usage : undefined;
  return {
    text,
    tokensUsed: typeof usage?.total_tokens === "number" ? usage.total_tokens : undefined,
  };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {unknown} content
 * @returns {string}
 */
function readText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .map((chunk) => isRecord(chunk) && chunk.type === "text" && typeof chunk.text === "string" ? chunk.text : "")
    .join("");
}
