import type { Request, Response } from "express";
import type { ServerConfig } from "../config.js";
import type { ChatCompletionRequest, ChatCompletionChunk } from "../providers/types.js";
import { resolveProvider } from "../providers/index.js";

export function chatCompletions(config: ServerConfig) {
  return async (req: Request, res: Response): Promise<void> => {
    const body = req.body as ChatCompletionRequest;

    if (!body.model) {
      res.status(400).json({
        error: {
          message: "Missing required parameter: 'model'",
          type: "invalid_request_error",
          code: "missing_parameter",
        },
      });
      return;
    }

    if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({
        error: {
          message: "Missing required parameter: 'messages'",
          type: "invalid_request_error",
          code: "missing_parameter",
        },
      });
      return;
    }

    // Strip provider prefix from model name for the actual API call
    let modelName = body.model;
    if (modelName.includes("/")) {
      const parts = modelName.split("/");
      const prefix = parts[0];
      if (config.providers[prefix]) {
        modelName = parts.slice(1).join("/");
      }
    }

    const resolved = resolveProvider(body.model, config);
    if (!resolved) {
      res.status(400).json({
        error: {
          message: `No provider configured for model '${body.model}'. Configure providers via environment variables.`,
          type: "invalid_request_error",
          code: "model_not_found",
        },
      });
      return;
    }

    const requestWithModel: ChatCompletionRequest = { ...body, model: modelName };

    try {
      if (body.stream) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");

        const onChunk = (chunk: ChatCompletionChunk) => {
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        };

        await resolved.provider.chatCompletion(requestWithModel, onChunk);
        res.write("data: [DONE]\n\n");
        res.end();
      } else {
        const result = await resolved.provider.chatCompletion(requestWithModel);
        res.json(result);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Internal server error";
      const status = message.includes("(401)") || message.includes("(403)") ? 401 : 500;
      res.status(status).json({
        error: {
          message,
          type: "api_error",
          code: status === 401 ? "authentication_error" : "internal_error",
        },
      });
    }
  };
}
