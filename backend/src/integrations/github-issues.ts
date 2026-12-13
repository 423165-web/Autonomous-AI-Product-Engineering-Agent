import type { DraftPullRequest, GitHubReviewTicket } from "@/lib/types";

export type GitHubIssuesConfig = { token: string; repository: string };
type FetchLike = typeof fetch;
type IssuePayload = { number?: unknown; html_url?: unknown; created_at?: unknown; body?: unknown };
type RepositoryPayload = { private?: unknown };

export class GitHubIntegrationError extends Error {
  constructor(message: string, readonly statusCode = 502) {
    super(message);
    this.name = "GitHubIntegrationError";
  }
}

export function getGitHubIssuesConfig(): GitHubIssuesConfig | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  const repository = process.env.GITHUB_TEST_REPOSITORY?.trim();
  return token && repository ? { token, repository } : null;
}

function safeText(value: string, maxLength: number): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function validateRepository(repository: string): { owner: string; name: string } {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new GitHubIntegrationError("Set GITHUB_TEST_REPOSITORY to one explicit owner/repository target.", 503);
  }
  const [owner, name] = repository.split("/");
  return { owner, name };
}

export async function createGitHubReviewTicket(
  draft: DraftPullRequest,
  caseId: string,
  config: GitHubIssuesConfig | null = getGitHubIssuesConfig(),
  fetcher: FetchLike = fetch,
): Promise<GitHubReviewTicket> {
  if (!config?.token || !config.repository) {
    throw new GitHubIntegrationError("GitHub issue integration is not configured. Set GITHUB_TOKEN and GITHUB_TEST_REPOSITORY in backend/.env.local.", 503);
  }
  if (draft.status !== "approved_for_merge" || !draft.reviewedBy?.endsWith("(engineer)")) {
    throw new GitHubIntegrationError("An authenticated engineer must approve this draft before creating an external ticket.", 409);
  }
  if (!draft.tests.patchedPassed || draft.tests.failedTests !== 0) {
    throw new GitHubIntegrationError("Only a draft with passing sandbox tests can be sent for external review.", 409);
  }
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) {
    throw new GitHubIntegrationError("Invalid case identifier.", 400);
  }

  const { owner, name } = validateRepository(config.repository);
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${config.token}`,
    "X-GitHub-Api-Version": "2026-03-10",
    "Content-Type": "application/json",
  };

  async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(url, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new GitHubIntegrationError("Could not reach GitHub. No integration result was saved; you can retry.", 502);
    }
    const payload: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
        ? payload.message.slice(0, 240)
        : "GitHub returned an error.";
      throw new GitHubIntegrationError(`GitHub request failed (${response.status}): ${message}`, response.status === 401 || response.status === 403 ? 502 : response.status);
    }
    return payload as T;
  }

  const repositoryInfo = await request<RepositoryPayload>(base);
  if (repositoryInfo.private !== true) {
    throw new GitHubIntegrationError("The configured GitHub target must be a private test repository. No issue was created.", 409);
  }

  const marker = `<!-- resolve-ai-case-id:${caseId} -->`;
  const existing = await request<IssuePayload[]>(`${base}/issues?state=all&per_page=100`);
  const prior = existing.find((issue) => typeof issue.body === "string" && issue.body.includes(marker));
  if (prior && typeof prior.number === "number" && typeof prior.html_url === "string") {
    return {
      number: prior.number,
      url: prior.html_url,
      repository: config.repository,
      createdAt: typeof prior.created_at === "string" ? prior.created_at : new Date().toISOString(),
    };
  }

  const title = safeText(`[Resolve review ${caseId.slice(0, 8)}] ${draft.title}`, 240);
  const body = [
    "## Engineer-approved sandbox change",
    "",
    `This review ticket was created after an authenticated engineer approved the local draft. Case: \`${caseId}\`.`,
    marker,
    "",
    "### Summary",
    safeText(draft.summary, 1800),
    "",
    "### Root cause",
    safeText(draft.rootCause, 1200),
    "",
    "### Sandbox verification",
    `- Baseline: ${safeText(draft.tests.baselineSummary, 300)}`,
    `- Patched: ${safeText(draft.tests.patchedSummary, 300)}`,
    `- Results: ${draft.tests.passedTests}/${draft.tests.totalTests} passed; ${draft.tests.failedTests} failed`,
    `- Sandbox artifact: \`${safeText(draft.sandboxPath, 180)}\``,
    "",
    "Production was not modified. This issue does not merge, deploy, or change repository files.",
  ].join("\n");

  const created = await request<IssuePayload>(`${base}/issues`, "POST", { title, body });
  if (typeof created.number !== "number" || typeof created.html_url !== "string") {
    throw new GitHubIntegrationError("GitHub returned an issue without a valid number or URL.");
  }
  return {
    number: created.number,
    url: created.html_url,
    repository: config.repository,
    createdAt: typeof created.created_at === "string" ? created.created_at : new Date().toISOString(),
  };
}
