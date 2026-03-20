import type { ServerConfig, ProviderConfig } from "../config.js";
import type { Provider } from "./types.js";
import { ClaudeProvider } from "./claude-provider.js";
import { OpenAIProvider } from "./openai-provider.js";

export function createProvider(name: string, config: ProviderConfig): Provider {
  switch (config.type) {
    case "claude":
      return new ClaudeProvider(config);
    case "gemini":
      return new OpenAIProvider(config, "gemini");
    case "openai":
    default:
      return new OpenAIProvider(config, name);
  }
}

export function resolveProvider(
  model: string,
  serverConfig: ServerConfig
): { provider: Provider; providerName: string } | null {
  // Check for provider prefix (e.g. "claude/claude-sonnet-4-20250514")
  if (model.includes("/")) {
    const [prefix, ...rest] = model.split("/");
    const providerConfig = serverConfig.providers[prefix];
    if (providerConfig) {
      return {
        provider: createProvider(prefix, providerConfig),
        providerName: prefix,
      };
    }
    // If prefix doesn't match a provider, treat whole string as model name
    void rest;
  }

  // Try to match model to provider by known prefixes
  const modelLower = model.toLowerCase();

  if (modelLower.startsWith("claude-") && serverConfig.providers.claude) {
    return {
      provider: createProvider("claude", serverConfig.providers.claude),
      providerName: "claude",
    };
  }

  if (modelLower.startsWith("gemini-") && serverConfig.providers.gemini) {
    return {
      provider: createProvider("gemini", serverConfig.providers.gemini),
      providerName: "gemini",
    };
  }

  if (
    (modelLower.startsWith("gpt-") || modelLower.startsWith("o1") || modelLower.startsWith("o3") || modelLower.startsWith("o4")) &&
    serverConfig.providers.openai
  ) {
    return {
      provider: createProvider("openai", serverConfig.providers.openai),
      providerName: "openai",
    };
  }

  // Fallback: try first available provider
  const [firstName, firstConfig] = Object.entries(serverConfig.providers)[0] || [];
  if (firstName && firstConfig) {
    return {
      provider: createProvider(firstName, firstConfig),
      providerName: firstName,
    };
  }

  return null;
}

export type { Provider, ModelInfo, ChatCompletionRequest } from "./types.js";
