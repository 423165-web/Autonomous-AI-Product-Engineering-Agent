import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { analyzeWithOllama } from "@/llm/provider";
import { runSandboxWorkflow } from "@/lib/workflow";
import { applyProductDiscovery } from "@/lib/product-discovery";
import { createGitHubReviewTicket, GitHubIntegrationError } from "../integrations/github-issues";
import { databaseConfigured } from "@/lib/db/pool";
import { getCase, listCases, saveCase } from "@/lib/case-store";
import { canReview, requireAuth, type AuthenticatedIdentity, type ReviewKind } from "../auth/session";
import type { CaseAnalysis, CaseEvent, CaseRecord, HumanReviewRecord, Message, ToolCallSummary } from "@/lib/types";

const router = Router();
router.use(requireAuth);

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function makeEvent(
  type: CaseEvent["type"],
  summary: string,
  actor: AuthenticatedIdentity,
): CaseEvent {
  return {
    id: randomUUID(),
    at: new Date().toISOString(),
    type,
    summary,
    actorId: actor.id,
    actorRole: actor.role,
  };
}

function canAccessCase(identity: AuthenticatedIdentity, record: CaseRecord): boolean {
  if (identity.role === "requester") return record.requesterId === identity.id;
  if (identity.role === "product_manager") return record.analysis.prd.length > 0;
  return Boolean(record.analysis.draftPr);
}

router.get("/", async (request: Request, response: Response) => {
  try {
    const identity = request.auth!;
    const records = await listCases();
    const visibleRecords = records.filter((record) => canAccessCase(identity, record));
    response.json({
      storage: databaseConfigured() ? "postgres" : "local",
      cases: visibleRecords.map(({ id, createdAt, updatedAt, analysis }) => ({
        id,
        createdAt,
        updatedAt,
        category: analysis.category,
        status: analysis.status,
        productRequirementReview: analysis.productRequirementReview?.status ?? (analysis.prd.length ? "pending" : null),
        draftPrStatus: analysis.draftPr?.status ?? null,
      })),
    });
  } catch (error) {
    console.error("Could not list cases", error);
    response.status(500).json({ error: "Could not load saved cases." });
  }
});

router.get("/:caseId", async (request: Request, response: Response) => {
  try {
    const routeCaseId = request.params.caseId;
    const record = await getCase(Array.isArray(routeCaseId) ? routeCaseId[0] : routeCaseId);
    if (!record || !canAccessCase(request.auth!, record)) {
      response.status(404).json({ error: "Saved case not found." });
      return;
    }
    response.json(record);
  } catch (error) {
    console.error("Could not load case", error);
    response.status(500).json({ error: "Could not load saved case." });
  }
});

router.post("/", async (request: Request, response: Response) => {
  try {
    const identity = request.auth!;
    if (identity.role !== "requester") {
      response.status(403).json({ error: "Only requesters can submit or update intake cases." });
      return;
    }
    const body: unknown = request.body;
    if (!isObject(body) || typeof body.message !== "string" || !body.message.trim()) {
      response.status(400).json({ error: "Enter a non-empty message." });
      return;
    }

    const message = body.message.trim();
    if (message.length > 5000) {
      response.status(413).json({ error: "Please keep each message under 5,000 characters." });
      return;
    }

    const caseId = typeof body.caseId === "string" ? body.caseId : null;
    if (caseId && !/^[0-9a-f-]{36}$/i.test(caseId)) {
      response.status(400).json({ error: "Invalid case ID." });
      return;
    }

    const existing = caseId ? await getCase(caseId) : null;
    if (caseId && (!existing || !canAccessCase(identity, existing))) {
      response.status(404).json({ error: "Saved case not found." });
      return;
    }

    const effectiveCaseId = existing?.id ?? randomUUID();
    const priorMessages = existing?.messages ?? [];
    const conversation: Message[] = [...priorMessages, { role: "user", content: message }];
    let mode: "ollama" | "sandbox" = "ollama";
    let providerWarning: string | null = null;
    let analysis: CaseAnalysis;
    let toolCalls: ToolCallSummary[] = [];

    try {
      const result = await analyzeWithOllama(conversation, effectiveCaseId);
      analysis = result.analysis;
      toolCalls = result.toolCalls;
    } catch (error) {
      console.error("Ollama analysis failed; using sandbox workflow", error);
      mode = "sandbox";
      providerWarning = "Local Ollama could not complete the analysis, so this response uses the sandbox workflow.";
      const fallback = await runSandboxWorkflow(message, priorMessages, effectiveCaseId);
      analysis = fallback.analysis;
      toolCalls = fallback.toolCalls;
    }

    analysis = applyProductDiscovery(
      analysis,
      conversation.filter((item) => item.role === "user").map((item) => item.content).join(" "),
    );

    if (analysis.prd.length > 0) {
      const previousReview = existing?.analysis.productRequirementReview;
      const prdUnchanged = JSON.stringify(existing?.analysis.prd ?? []) === JSON.stringify(analysis.prd);
      analysis = {
        ...analysis,
        productRequirementReview: previousReview && prdUnchanged && previousReview.status !== "changes_requested"
          ? previousReview
          : { status: "pending" },
      };
    }

    const now = new Date().toISOString();
    const events = existing ? [...existing.events] : [];
    events.push(makeEvent("request_received", identity.username + " added a message (" + message.length + " characters).", identity));
    if (existing && existing.analysis.category !== analysis.category) {
      events.push(makeEvent(
        "classification_changed",
        "Classification changed from " + existing.analysis.category + " to " + analysis.category + ".",
        identity,
      ));
    }
    const prSuffix = analysis.draftPr
      ? " Draft PR " + analysis.draftPr.id + " created for human review (production untouched)."
      : "";
    events.push(makeEvent(
      "analysis_completed",
      "Analysis completed as " + analysis.category + "; status: " + analysis.status + "." + prSuffix,
      identity,
    ));

    const record: CaseRecord = {
      id: effectiveCaseId,
      requesterId: existing?.requesterId ?? identity.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      messages: [...conversation, { role: "assistant", content: analysis.response }],
      analysis,
      events,
    };
    await saveCase(record);

    response.json({
      caseId: record.id,
      analysis,
      mode,
      providerWarning,
      storage: databaseConfigured() ? "postgres" : "local",
      events: record.events,
      toolCalls,
    });
  } catch (error) {
    console.error("Could not process case", error);
    response.status(500).json({ error: "Could not process this case." });
  }
});

router.post("/:caseId/review", async (request: Request, response: Response) => {
  try {
    const identity = request.auth!;
    const routeCaseId = request.params.caseId;
    const caseId = Array.isArray(routeCaseId) ? routeCaseId[0] : routeCaseId;
    if (!caseId || !/^[0-9a-f-]{36}$/i.test(caseId)) {
      response.status(400).json({ error: "Invalid case ID." });
      return;
    }

    const existing = await getCase(caseId);
    if (!existing || !canAccessCase(identity, existing)) {
      response.status(404).json({ error: "Saved case not found." });
      return;
    }

    const body: unknown = request.body;
    if (
      !isObject(body) ||
      (body.kind !== "product_requirement" && body.kind !== "draft_pr") ||
      (body.decision !== "approve" && body.decision !== "request_changes")
    ) {
      response.status(400).json({ error: "Provide a review kind and an approve or request_changes decision." });
      return;
    }
    const kind = body.kind as ReviewKind;
    if (!canReview(identity, kind)) {
      response.status(403).json({
        error: kind === "draft_pr"
          ? "Only an authenticated engineer can approve or request changes on a draft PR."
          : "Only an authenticated product manager can approve or request changes on a product requirement.",
      });
      return;
    }

    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
    if (body.decision === "request_changes" && note.length < 5) {
      response.status(400).json({ error: "Add a short review note when requesting changes." });
      return;
    }

    const now = new Date().toISOString();
    const status = body.decision === "approve" ? "approved" : "changes_requested";
    let updatedAnalysis: CaseAnalysis;
    let target: string;

    if (kind === "draft_pr") {
      const draftPr = existing.analysis.draftPr;
      if (!draftPr) {
        response.status(400).json({ error: "This case does not have a draft PR to review." });
        return;
      }
      if (draftPr.status !== "pending_human_review") {
        response.status(409).json({ error: "This draft PR has already been reviewed." });
        return;
      }
      target = "Draft PR " + draftPr.id;
      updatedAnalysis = {
        ...existing.analysis,
        nextAction: status === "approved"
          ? "Draft PR approved by " + identity.username + ". It is ready for manual merge via the standard release pipeline; production was not changed."
          : "Address the engineer's review note in the isolated sandbox, then submit a new draft PR.",
        draftPr: {
          ...draftPr,
          status: status === "approved" ? "approved_for_merge" : "changes_requested",
          reviewedAt: now,
          reviewedBy: identity.username + " (engineer)",
          ...(note ? { reviewNote: note } : {}),
        },
      };
    } else {
      if (existing.analysis.prd.length === 0) {
        response.status(400).json({ error: "This case has no product requirement draft to review." });
        return;
      }
      if (body.decision === "approve" && (!existing.analysis.productDiscovery || Object.values(existing.analysis.productDiscovery).some((field) => field.status === "open"))) {
        response.status(409).json({ error: "Complete all product discovery areas before approving this requirement." });
        return;
      }
      const priorReview = existing.analysis.productRequirementReview;
      if (priorReview && priorReview.status !== "pending") {
        response.status(409).json({ error: "This product requirement has already been reviewed." });
        return;
      }
      target = "Product requirement";
      const review: HumanReviewRecord = {
        status,
        reviewerId: identity.id,
        reviewerName: identity.username,
        reviewerRole: "product_manager",
        reviewedAt: now,
        ...(note ? { note } : {}),
      };
      updatedAnalysis = {
        ...existing.analysis,
        productRequirementReview: review,
        nextAction: status === "approved"
          ? "Product manager approved the discovery draft. Engineering can refine scope and prepare implementation tickets."
          : "Address the product manager's review note before circulating the requirement again.",
      };
    }

    const summary = status === "approved"
      ? identity.username + " (" + identity.role + ") approved " + target + "."
      : identity.username + " (" + identity.role + ") requested changes on " + target + ": " + note;
    const reviewEvent = makeEvent("human_review_decision", summary, identity);
    const updatedRecord: CaseRecord = {
      ...existing,
      updatedAt: now,
      analysis: updatedAnalysis,
      events: [...existing.events, reviewEvent],
    };
    await saveCase(updatedRecord);

    response.json({
      caseId: updatedRecord.id,
      analysis: updatedRecord.analysis,
      events: updatedRecord.events,
      review: { kind, status, reviewer: identity.username, reviewedAt: now, note: note || null },
    });
  } catch (error) {
    console.error("Could not save human review", error);
    response.status(500).json({ error: "Could not save human review." });
  }
});


router.post("/:caseId/github-review-ticket", async (request: Request, response: Response) => {
  try {
    const identity = request.auth!;
    if (identity.role !== "engineer") {
      response.status(403).json({ error: "Only an authenticated engineer can create an external review ticket." });
      return;
    }

    const routeCaseId = request.params.caseId;
    const caseId = Array.isArray(routeCaseId) ? routeCaseId[0] : routeCaseId;
    if (!caseId || !/^[0-9a-f-]{36}$/i.test(caseId)) {
      response.status(400).json({ error: "Invalid case ID." });
      return;
    }

    const existing = await getCase(caseId);
    if (!existing || !canAccessCase(identity, existing) || !existing.analysis.draftPr) {
      response.status(404).json({ error: "Approved draft case not found." });
      return;
    }

    const draft = existing.analysis.draftPr;
    if (draft.githubReviewTicket) {
      response.json({ caseId, analysis: existing.analysis, events: existing.events, ticket: draft.githubReviewTicket });
      return;
    }
    if (draft.status !== "approved_for_merge" || !draft.reviewedBy?.endsWith("(engineer)") || !draft.tests.patchedPassed) {
      response.status(409).json({ error: "An engineer must approve a passing sandbox draft before an external ticket can be created." });
      return;
    }

    const ticket = await createGitHubReviewTicket(draft, existing.id);
    const now = new Date().toISOString();
    const updatedRecord: CaseRecord = {
      ...existing,
      updatedAt: now,
      analysis: {
        ...existing.analysis,
        nextAction: "GitHub review issue #" + ticket.number + " created in " + ticket.repository + ". Review and manage it in GitHub; no code was merged or deployed.",
        draftPr: { ...draft, githubReviewTicket: ticket },
      },
      events: [...existing.events, makeEvent(
        "human_review_decision",
        identity.username + " (engineer) created GitHub issue #" + ticket.number + " in " + ticket.repository + " after approving the sandbox draft.",
        identity,
      )],
    };
    await saveCase(updatedRecord);
    response.status(201).json({ caseId, analysis: updatedRecord.analysis, events: updatedRecord.events, ticket });
  } catch (error) {
    if (error instanceof GitHubIntegrationError) {
      response.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error("Could not create GitHub review ticket", error);
    response.status(502).json({ error: "Could not create the GitHub review ticket." });
  }
});

export default router;
