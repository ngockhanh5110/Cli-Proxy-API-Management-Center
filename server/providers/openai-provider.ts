import type { ProviderConfig } from "../config.js";
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
  ModelInfo,
  Provider,
} from "./types.js";

export class OpenAIProvider implements Provider {
  constructor(
    private config: ProviderConfig,
    private providerName: string = "openai"
  ) {}

  async chatCompletion(
    req: ChatCompletionRequest,
    onChunk?: (chunk: ChatCompletionChunk) => void
  ): Promise<ChatCompletionResponse> {
    const url = `${this.config.baseUrl}/chat/completions`;

    const body: Record<string, unknown> = {
      model: req.model,
      messages: req.messages,
      stream: !!onChunk,
    };
    if (req.temperature !== undefined) body.temperature = req.temperature;
    if (req.top_p !== undefined) body.top_p = req.top_p;
    if (req.max_tokens !== undefined) body.max_tokens = req.max_tokens;
    if (req.stop !== undefined) body.stop = req.stop;
    if (req.presence_penalty !== undefined) body.presence_penalty = req.presence_penalty;
    if (req.frequency_penalty !== undefined) body.frequency_penalty = req.frequency_penalty;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`${this.providerName} API error (${response.status}): ${errorBody}`);
    }

    if (onChunk && response.body) {
      return this.handleStream(response, req.model, onChunk);
    }

    return (await response.json()) as ChatCompletionResponse;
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
        if (data === "[DONE]") continue;

        try {
          const chunk = JSON.parse(data) as ChatCompletionChunk;
          onChunk(chunk);
          const content = chunk.choices?.[0]?.delta?.content;
          if (content) fullContent += content;
        } catch {
          // skip malformed chunks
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
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    };
  }

  async listModels(): Promise<ModelInfo[]> {
    if (this.config.models?.length) {
      return this.config.models.map((id) => ({
        id,
        object: "model" as const,
        created: 0,
        owned_by: this.providerName,
      }));
    }

    try {
      const url = `${this.config.baseUrl}/models`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${this.config.apiKey}` },
      });
      if (!response.ok) return [];
      const data = (await response.json()) as { data: ModelInfo[] };
      return (data.data || []).map((m) => ({
        ...m,
        owned_by: m.owned_by || this.providerName,
      }));
    } catch {
      return [];
    }
  }
}
