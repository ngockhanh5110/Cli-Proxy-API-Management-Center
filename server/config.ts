export interface ProviderConfig {
  type: "openai" | "claude" | "gemini";
  apiKey: string;
  baseUrl: string;
  models?: string[];
}

export interface ServerConfig {
  port: number;
  apiKey: string | null;
  providers: Record<string, ProviderConfig>;
}

export function loadConfig(): ServerConfig {
  const providers: Record<string, ProviderConfig> = {};

  // Claude / Anthropic
  if (process.env.ANTHROPIC_API_KEY) {
    providers.claude = {
      type: "claude",
      apiKey: process.env.ANTHROPIC_API_KEY,
      baseUrl: process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
      models: process.env.ANTHROPIC_MODELS?.split(",").map((m) => m.trim()),
    };
  }

  // OpenAI
  if (process.env.OPENAI_API_KEY) {
    providers.openai = {
      type: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      models: process.env.OPENAI_MODELS?.split(",").map((m) => m.trim()),
    };
  }

  // Gemini (via OpenAI-compatible endpoint)
  if (process.env.GEMINI_API_KEY) {
    providers.gemini = {
      type: "gemini",
      apiKey: process.env.GEMINI_API_KEY,
      baseUrl:
        process.env.GEMINI_BASE_URL ||
        "https://generativelanguage.googleapis.com/v1beta/openai",
      models: process.env.GEMINI_MODELS?.split(",").map((m) => m.trim()),
    };
  }

  // Additional OpenAI-compatible providers (PROVIDER_<NAME>_API_KEY, PROVIDER_<NAME>_BASE_URL)
  for (const [key, value] of Object.entries(process.env)) {
    const match = key.match(/^PROVIDER_(\w+)_API_KEY$/);
    if (match && value) {
      const name = match[1].toLowerCase();
      const baseUrl = process.env[`PROVIDER_${match[1]}_BASE_URL`];
      if (baseUrl) {
        providers[name] = {
          type: "openai",
          apiKey: value,
          baseUrl,
          models: process.env[`PROVIDER_${match[1]}_MODELS`]
            ?.split(",")
            .map((m) => m.trim()),
        };
      }
    }
  }

  return {
    port: parseInt(process.env.PORT || "3000", 10),
    apiKey: process.env.API_KEY || null,
    providers,
  };
}
