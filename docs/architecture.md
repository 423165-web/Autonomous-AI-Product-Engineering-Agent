# Architecture

## Runtime components

```text
Browser / Next.js UI
        |
        | Authorization header
        v
Express API
  |- Authentication and role authorization
  |- Case conversation routes
  |- Ollama provider or deterministic sandbox fallback
  |- Authorized tool executor and policy
  |- Human review routes
  |- GitHub private-repository issue integration
        |
        +--> PostgreSQL or local JSON case storage
        +--> Seeded demo application and knowledge data
        +--> Isolated sandbox copy and test runner
```

## Core flows

### Intake and analysis

The API appends each requester message to the persisted conversation, asks Ollama to produce a structured analysis, or falls back to the deterministic sandbox workflow. Product discovery is applied after model analysis so open discovery fields remain synchronized with all prior user answers.

### Tool authorization

Tool calls pass through an allowlist and actor-role policy. Arguments are validated before execution. The catalog distinguishes read-only tools, sandbox-write tools, sandbox verification, and draft-PR creation. Production mutation names are explicitly denied.

### Persistence

PostgreSQL is used when `DATABASE_URL` is configured. Otherwise, cases are stored as JSON. Every classification change and human review decision is added to an actor-attributed audit event list.

### Human oversight

Requesters own their submitted cases. Product managers review requirements. Engineers review sandbox PR drafts. Production changes, external merging, and GitHub ticket creation require explicit human approval or a separate engineer action.

## Failure handling

- Ollama connection or response failure falls back to the deterministic sandbox workflow.
- Invalid model output is rejected before it is stored.
- Tool failures become failed, actor-attributed tool summaries rather than silently successful actions.
- Failing sandbox patches cannot produce a draft PR.
- GitHub integration failures do not change the case state and are safe to retry.
- Invalid or expired sessions receive a 401 response.

## Primary remaining integration boundaries

Live application APIs, databases, source repositories, CI systems, ticketing, and notifications should be added behind authenticated integration adapters. Every adapter should have explicit scope, allowlist, timeout, retry, audit, and human-approval requirements.
