import cors from "cors";
import dotenv from "dotenv";
import express, { type ErrorRequestHandler } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import caseRoutes from "./routes/cases";
import authRoutes from "./routes/auth";
import { getToolCatalog } from "./routes/tools";
import { getDatabaseStatus } from "./routes/db-status";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(moduleDirectory, "../.env.local") });

const app = express();
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

app.use(cors({ origin: frontendOrigin, methods: ["GET", "POST", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json({ limit: "32kb" }));

app.get("/health", (_request, response) => response.json({ status: "ok", service: "backend" }));
app.use("/api/auth", authRoutes);
app.get("/api/tools", getToolCatalog);
app.get("/api/db/status", getDatabaseStatus);
app.use("/api/cases", caseRoutes);

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  console.error("Backend request failed", error);
  response.status(400).json({ error: "The backend could not process this request." });
};
app.use(errorHandler);

const port = Number(process.env.PORT || 4000);
app.listen(port, "127.0.0.1", () => {
  console.log("Backend API listening on http://127.0.0.1:" + port);
});
