import express from "express";
import { chatCompletions } from "./routes/chat-completions.js";
import { listModels, retrieveModel } from "./routes/models.js";
import { authMiddleware } from "./middleware/auth.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = express();

app.use(express.json({ limit: "10mb" }));

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// OpenAI-compatible API routes
app.post("/v1/chat/completions", authMiddleware(config), chatCompletions(config));
app.get("/v1/models", authMiddleware(config), listModels(config));
app.get("/v1/models/:model", authMiddleware(config), retrieveModel(config));

const port = config.port;
app.listen(port, () => {
  console.log(`OpenAI-compatible API server running on http://localhost:${port}`);
  console.log(`Configured providers: ${Object.keys(config.providers).join(", ")}`);
  if (config.apiKey) {
    console.log("API key authentication: enabled");
  } else {
    console.log("API key authentication: disabled (set API_KEY to enable)");
  }
});
