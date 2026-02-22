import express from "express";
import pinoHttp from "pino-http";
import { logger } from "./config/logger";
import analyticsRoutes from "./routes/analytics";
import { errorHandler } from "./middleware/error_handler";

const app = express();

app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) => req.url === "/health",
    },
  })
);

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/analytics", analyticsRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
});

app.use(errorHandler);

export default app;
