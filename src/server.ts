import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeProject, isDirectory } from "./analyzer/index.js";

const app = express();
const port = Number(process.env.PORT ?? 4174);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, "public");

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/api/analyze", async (request, response) => {
  const targetPath = typeof request.body?.path === "string" ? request.body.path : "";
  const includeRegistryMetadata = request.body?.includeRegistryMetadata !== false;

  if (!targetPath.trim()) {
    response.status(400).json({ error: "Path is required." });
    return;
  }

  const resolvedPath = path.resolve(targetPath);
  if (!(await isDirectory(resolvedPath))) {
    response.status(400).json({ error: "Path must point to an existing directory." });
    return;
  }

  try {
    const report = await analyzeProject(resolvedPath, { includeRegistryMetadata });
    response.json(report);
  } catch (error) {
    response.status(500).json({
      error: error instanceof Error ? error.message : "Analysis failed."
    });
  }
});

app.use(express.static(publicDir));

app.use((_request, response) => {
  response.sendFile(path.join(publicDir, "index.html"));
});

app.listen(port, () => {
  console.log(`pnpmcheker running at http://localhost:${port}`);
});
