import type { Request, Response } from "express";
import type { ServerConfig } from "../config.js";
import type { ModelInfo } from "../providers/types.js";
import { createProvider } from "../providers/index.js";

export function listModels(config: ServerConfig) {
  return async (_req: Request, res: Response): Promise<void> => {
    try {
      const allModels: ModelInfo[] = [];

      const promises = Object.entries(config.providers).map(async ([name, providerConfig]) => {
        const provider = createProvider(name, providerConfig);
        const models = await provider.listModels();
        return models;
      });

      const results = await Promise.allSettled(promises);
      for (const result of results) {
        if (result.status === "fulfilled") {
          allModels.push(...result.value);
        }
      }

      res.json({
        object: "list",
        data: allModels,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to list models";
      res.status(500).json({
        error: { message, type: "api_error", code: "internal_error" },
      });
    }
  };
}

export function retrieveModel(config: ServerConfig) {
  return async (req: Request, res: Response): Promise<void> => {
    const modelId = req.params.model;

    try {
      for (const [name, providerConfig] of Object.entries(config.providers)) {
        const provider = createProvider(name, providerConfig);
        const models = await provider.listModels();
        const found = models.find((m) => m.id === modelId);
        if (found) {
          res.json(found);
          return;
        }
      }

      res.status(404).json({
        error: {
          message: `Model '${modelId}' not found`,
          type: "invalid_request_error",
          code: "model_not_found",
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to retrieve model";
      res.status(500).json({
        error: { message, type: "api_error", code: "internal_error" },
      });
    }
  };
}
