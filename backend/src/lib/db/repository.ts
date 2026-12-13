import type { CaseAnalysis, CaseEvent, CaseRecord, Message } from "@/lib/types";
import { getPool } from "@/lib/db/pool";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseAnalysis(value: CaseAnalysis | string): CaseAnalysis {
  return typeof value === "string" ? JSON.parse(value) as CaseAnalysis : value;
}

function makeRecord(
  row: { id: string; requester_id?: string | null; created_at: Date | string; updated_at: Date | string; analysis: CaseAnalysis | string },
  messages: Message[],
  events: Array<{
    id: string;
    at: Date | string;
    type: CaseEvent["type"];
    summary: string;
    actor_id?: string | null;
    actor_role?: CaseEvent["actorRole"] | null;
  }>,
): CaseRecord {
  return {
    id: row.id,
    requesterId: row.requester_id ?? null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    analysis: parseAnalysis(row.analysis),
    messages,
    events: events.map((item) => ({
      id: item.id,
      at: toIso(item.at),
      type: item.type,
      summary: item.summary,
      ...(item.actor_id ? { actorId: item.actor_id } : {}),
      ...(item.actor_role ? { actorRole: item.actor_role } : {}),
    })),
  };
}

export async function getDatabaseCase(id: string): Promise<CaseRecord | null> {
  const pool = getPool();
  const result = await pool.query<{
    id: string;
    created_at: Date | string;
    updated_at: Date | string;
    analysis: CaseAnalysis | string;
    requester_id: string | null;
  }>("SELECT id, requester_id, created_at, updated_at, analysis FROM cases WHERE id = $1", [id]);
  const row = result.rows[0];
  if (!row) return null;

  const [messageResult, eventResult] = await Promise.all([
    pool.query<{ role: Message["role"]; content: string }>(
      "SELECT role, content FROM case_messages WHERE case_id = $1 ORDER BY position",
      [id],
    ),
    pool.query<{ id: string; at: Date | string; type: CaseEvent["type"]; summary: string; actor_id: string | null; actor_role: CaseEvent["actorRole"] | null }>(
      "SELECT id, created_at AS at, event_type AS type, summary, actor_id, actor_role FROM case_events WHERE case_id = $1 ORDER BY created_at, id",
      [id],
    ),
  ]);

  return makeRecord(row, messageResult.rows, eventResult.rows);
}

export async function listDatabaseCases(): Promise<CaseRecord[]> {
  const pool = getPool();
  const result = await pool.query<{
    id: string;
    requester_id: string | null;
    created_at: Date | string;
    updated_at: Date | string;
    analysis: CaseAnalysis | string;
  }>("SELECT id, requester_id, created_at, updated_at, analysis FROM cases ORDER BY updated_at DESC LIMIT 100");
  if (result.rows.length === 0) return [];

  const ids = result.rows.map((row) => row.id);
  const [messageResult, eventResult] = await Promise.all([
    pool.query<{ case_id: string; role: Message["role"]; content: string; position: number }>(
      "SELECT case_id, role, content, position FROM case_messages WHERE case_id = ANY($1::uuid[]) ORDER BY case_id, position",
      [ids],
    ),
    pool.query<{ case_id: string; id: string; at: Date | string; type: CaseEvent["type"]; summary: string; actor_id: string | null; actor_role: CaseEvent["actorRole"] | null }>(
      "SELECT case_id, id, created_at AS at, event_type AS type, summary, actor_id, actor_role FROM case_events WHERE case_id = ANY($1::uuid[]) ORDER BY created_at, id",
      [ids],
    ),
  ]);

  return result.rows.map((row) => makeRecord(
    row,
    messageResult.rows.filter((item) => item.case_id === row.id).map(({ role, content }) => ({ role, content })),
    eventResult.rows.filter((item) => item.case_id === row.id).map(({ id, at, type, summary, actor_id, actor_role }) => ({
      id, at, type, summary, ...(actor_id ? { actorId: actor_id } : {}), ...(actor_role ? { actorRole: actor_role } : {}),
    })),
  ));
}

export async function saveDatabaseCase(record: CaseRecord): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO cases (id, requester_id, created_at, updated_at, analysis)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (id) DO UPDATE SET updated_at = EXCLUDED.updated_at, analysis = EXCLUDED.analysis`,
      [record.id, record.requesterId ?? null, record.createdAt, record.updatedAt, JSON.stringify(record.analysis)],
    );

    for (const [position, message] of record.messages.entries()) {
      await client.query(
        `INSERT INTO case_messages (case_id, position, role, content, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (case_id, position) DO UPDATE SET role = EXCLUDED.role, content = EXCLUDED.content`,
        [record.id, position, message.role, message.content, record.updatedAt],
      );
    }

    for (const item of record.events) {
      await client.query(
        `INSERT INTO case_events (id, case_id, event_type, summary, actor_id, actor_role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [item.id, record.id, item.type, item.summary, item.actorId ?? null, item.actorRole ?? null, item.at],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
