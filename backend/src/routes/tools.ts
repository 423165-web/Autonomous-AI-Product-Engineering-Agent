import type { Request, Response } from "express";
import { getAuthorizedToolCatalog } from "@/llm/tools";

export function getToolCatalog(_request: Request, response: Response): void {
  response.json(getAuthorizedToolCatalog());
}
