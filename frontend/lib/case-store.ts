import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CaseRecord } from "@/lib/types";

const casesDirectory = path.join(process.cwd(), ".local", "cases");

function validId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

async function ensureDirectory() {
  await mkdir(casesDirectory, { recursive: true });
}

export async function getCase(id: string): Promise<CaseRecord | null> {
  if (!validId(id)) return null;
  try {
    const contents = await readFile(path.join(casesDirectory, `${id}.json`), "utf8");
    return JSON.parse(contents) as CaseRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listCases(): Promise<CaseRecord[]> {
  try {
    const names = await readdir(casesDirectory);
    const files = names.filter((name) => /^[0-9a-f-]{36}\.json$/i.test(name));
    const records = await Promise.all(
      files.map(async (name) => JSON.parse(await readFile(path.join(casesDirectory, name), "utf8")) as CaseRecord),
    );
    return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function saveCase(record: CaseRecord): Promise<void> {
  await ensureDirectory();
  const destination = path.join(casesDirectory, `${record.id}.json`);
  const temporary = path.join(casesDirectory, `${record.id}.${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(record, null, 2), "utf8");
  await rename(temporary, destination);
}
