# Resolve AI - Product & Engineering Agent

An executable Next.js sandbox for demonstrating request intake, contextual questions, provisional classification, sample evidence, draft requirements, and human review.

## Run locally

1. Install Node.js 20.9 or newer if it is not already installed.
2. Open a terminal in this `frontend` folder.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open `http://localhost:3000`.

The demo has no external integrations or API key requirement. Its workflow logic lives in `lib/workflow.ts`, and the case endpoint is `app/api/cases/route.ts`.

## Current limits

- Classification and responses use deterministic demo logic, not an LLM.
- Case state is saved in the browser's local storage on that device.
- Evidence is sample data; no company logs, databases, tickets, or source code are connected.
- It does not write tickets, open pull requests, deploy code, or change production systems.

Replace the deterministic analysis in `lib/workflow.ts` with a model call and authorized tools when ready. Keep approval checks on the server before adding write-capable integrations.
