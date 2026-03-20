import type { ProviderConfig } from "../config.js";
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
  ChatMessage,
  ModelInfo,
  Provider,
} from "./types.js";

const ANTHROPIC_VERSION = "2023-06-01";

interface ClaudeMessage {
  role: "user" | "assistant";
  content: string;
}

interface ClaudeRequest {
  model: string;
  max_tokens: number;
  messages: ClaudeMessage[];
  system?: string;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  stream?: boolean;
}

interface ClaudeResponse {
  id: string;
  type: string;
  role: string;
  content: Array<{ type: string; text: string }>;
  model: string;
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number };
}

export class ClaudeProvider implements Provider {
  constructor(private config: ProviderConfig) {}

  async chatCompletion(
    req: ChatCompletionRequest,
    onChunk?: (chunk: ChatCompletionChunk) => void
  ): Promise<ChatCompletionResponse> {
    const url = `${this.config.baseUrl}/v1/messages`;
    const { system, messages } = this.convertMessages(req.messages);

    const body: ClaudeRequest = {
      model: req.model,
      max_tokens: req.max_tokens || 4096,
      messages,
      stream: !!onChunk,
    };
    if (system) body.system = system;
    if (req.temperature !== undefined) body.temperature = req.temperature;
    if (req.top_p !== undefined) body.top_p = req.top_p;
    if (req.stop) {
      body.stop_sequences = Array.isArray(req.stop) ? req.stop : [req.stop];
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.config.apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Claude API error (${response.status}): ${errorBody}`);
    }

    if (onChunk && response.body) {
      return this.handleStream(response, req.model, onChunk);
    }

    const claudeRes = (await response.json()) as ClaudeResponse;
    return this.toOpenAIResponse(claudeRes);
  }

  private convertMessages(messages: ChatMessage[]): {
    system: string | undefined;
    messages: ClaudeMessage[];
  } {
    let system: string | undefined;
    const converted: ClaudeMessage[] = [];

    for (const msg of messages) {
      if (msg.role === "system") {
        system = system ? `${system}\n${msg.content}` : msg.content;
      } else {
        converted.push({ role: msg.role as "user" | "assistant", content: msg.content });
      }
    }

    return { system, messages: converted };
  }

  private toOpenAIResponse(res: ClaudeResponse): ChatCompletionResponse {
    const text = res.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("");

    return {
      id: `chatcmpl-${res.id}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: res.model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: text },
          finish_reason: this.mapStopReason(res.stop_reason),
        },
      ],
      usage: {
        prompt_tokens: res.usage.input_tokens,
        completion_tokens: res.usage.output_tokens,
        total_tokens: res.usage.input_tokens + res.usage.output_tokens,
      },
    };
  }

  private mapStopReason(reason: string | null): string {
    if (!reason) return "stop";
    const map: Record<string, string> = {
      end_turn: "stop",
      stop_sequence: "stop",
      max_tokens: "length",
    };
    return map[reason] || "stop";
  }

  private async handleStream(
    response: Response,
    model: string,
    onChunk: (chunk: ChatCompletionChunk) => void
  ): Promise<ChatCompletionResponse> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullContent = "";
    const id = `chatcmpl-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);
    let inputTokens = 0;
    let outputTokens = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data: ")) continue;
        const data = trimmed.slice(6);

        try {
          const event = JSON.parse(data) as Record<string, unknown>;

          if (event.type === "message_start") {
            const msg = event.message as { usage?: { input_tokens?: number } };
            inputTokens = msg?.usage?.input_tokens || 0;
          } else if (event.type === "content_block_delta") {
            const delta = event.delta as { text?: string };
            const text = delta?.text || "";
            if (text) {
              fullContent += text;
              onChunk({
                id,
                object: "chat.completion.chunk",
                created,
                model,
                choices: [
                  {
                    index: 0,
                    delta: { content: text },
                    finish_reason: null,
                  },
                ],
              });
            }
          } else if (event.type === "message_delta") {
            const usage = (event as { usage?: { output_tokens?: number } }).usage;
            outputTokens = usage?.output_tokens || 0;
            onChunk({
              id,
              object: "chat.completion.chunk",
              created,
              model,
              choices: [
                {
                  index: 0,
                  delta: {},
                  finish_reason: "stop",
                },
              ],
            });
          }
        } catch {
          // skip malformed events
        }
      }
    }

    return {
      id,
      object: "chat.completion",
      created,
      model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: fullContent },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens: inputTokens,
        completion_tokens: outputTokens,
        total_tokens: inputTokens + outputTokens,
      },
    };
  }

  async listModels(): Promise<ModelInfo[]> {
    if (this.config.models?.length) {
      return this.config.models.map((id) => ({
        id,
        object: "model" as const,
        created: 0,
        owned_by: "anthropic",
      }));
    }

    // Default Claude models
    return [
      "claude-sonnet-4-20250514",
      "claude-haiku-4-20250414",
      "claude-opus-4-20250514",
    ].map((id) => ({
      id,
      object: "model" as const,
      created: 0,
      owned_by: "anthropic",
    }));
  }
}
