import type { Request, Response, NextFunction } from "express";
import type { ServerConfig } from "../config.js";

export function authMiddleware(config: ServerConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!config.apiKey) {
      next();
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        error: {
          message: "Missing or invalid Authorization header. Expected: Bearer <api-key>",
          type: "invalid_request_error",
          code: "invalid_api_key",
        },
      });
      return;
    }

    const token = authHeader.slice(7);
    if (token !== config.apiKey) {
      res.status(401).json({
        error: {
          message: "Invalid API key provided.",
          type: "invalid_request_error",
          code: "invalid_api_key",
        },
      });
      return;
    }

    next();
  };
}
