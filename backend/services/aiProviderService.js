const DEFAULT_TIMEOUT_MS = 20000;

function getProviderStatus() {
  const provider = (process.env.AI_PROVIDER || "none").trim().toLowerCase();

  if (provider === "openai") {
    return {
      provider,
      configured: Boolean(process.env.OPENAI_API_KEY && process.env.AI_MODEL),
      model: process.env.AI_MODEL || null
    };
  }

  if (provider === "gemini") {
    return {
      provider,
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.AI_MODEL),
      model: process.env.AI_MODEL || null
    };
  }

  if (provider === "ollama") {
    return {
      provider,
      configured: Boolean(process.env.AI_MODEL),
      model: process.env.AI_MODEL || null
    };
  }

  return { provider: "none", configured: false, model: null };
}

async function postJson(url, options) {
  const controller = new AbortController();
  const timeoutMs = Math.max(
    1000,
    Math.min(60000, Number(process.env.AI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
  );
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const error = new Error(`AI provider returned HTTP ${response.status}.`);
      error.code = "AI_PROVIDER_HTTP_ERROR";
      throw error;
    }

    return data;
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error(`AI provider timed out after ${timeoutMs} ms.`);
      timeoutError.code = "AI_PROVIDER_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function extractOpenAIText(data) {
  if (typeof data?.output_text === "string") return data.output_text;

  const parts = [];
  for (const item of data?.output || []) {
    if (item.type !== "message") continue;
    for (const content of item.content || []) {
      if (content.type === "output_text" && typeof content.text === "string") {
        parts.push(content.text);
      }
    }
  }

  return parts.join("\n").trim();
}

async function callOpenAI(systemPrompt, userPrompt) {
  const data = await postJson("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL,
      instructions: systemPrompt,
      input: userPrompt,
      max_output_tokens: 900,
      store: false
    })
  });

  return extractOpenAIText(data);
}

async function callGemini(systemPrompt, userPrompt) {
  const model = encodeURIComponent(process.env.AI_MODEL);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const data = await postJson(url, {
    method: "POST",
    headers: {
      "x-goog-api-key": process.env.GEMINI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      contents: [{
        role: "user",
        parts: [{ text: userPrompt }]
      }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens: 900
      }
    })
  });

  return (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text)
    .filter((text) => typeof text === "string")
    .join("\n")
    .trim();
}

function ollamaUrl() {
  const configured = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
  const base = new URL(configured);

  if (!["http:", "https:"].includes(base.protocol)) {
    throw new Error("OLLAMA_URL must use HTTP or HTTPS.");
  }

  base.pathname = `${base.pathname.replace(/\/+$/, "")}/api/chat`;
  return base.toString();
}

async function callOllama(systemPrompt, userPrompt) {
  const data = await postJson(ollamaUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.AI_MODEL,
      stream: false,
      format: "json",
      options: { temperature: 0.2 },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });

  return typeof data?.message?.content === "string"
    ? data.message.content.trim()
    : "";
}

async function generateText(systemPrompt, userPrompt) {
  const status = getProviderStatus();

  if (!status.configured) {
    const error = new Error(
      status.provider === "none"
        ? "No AI provider is configured."
        : `The ${status.provider} provider is missing required configuration.`
    );
    error.code = "AI_NOT_CONFIGURED";
    throw error;
  }

  if (status.provider === "openai") {
    return { provider: status.provider, text: await callOpenAI(systemPrompt, userPrompt) };
  }

  if (status.provider === "gemini") {
    return { provider: status.provider, text: await callGemini(systemPrompt, userPrompt) };
  }

  if (status.provider === "ollama") {
    return { provider: status.provider, text: await callOllama(systemPrompt, userPrompt) };
  }

  const error = new Error(`Unsupported AI provider: ${status.provider}.`);
  error.code = "AI_PROVIDER_UNSUPPORTED";
  throw error;
}

module.exports = {
  generateText,
  getProviderStatus
};