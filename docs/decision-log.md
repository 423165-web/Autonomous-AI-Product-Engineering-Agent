# Decision Log

| Decision | Approaches considered | Rejected because | Implemented approach |
| --- | --- | --- | --- |
| Preserve safety while demonstrating autonomy | Direct production integrations | Credentials and production side effects would make the demo unsafe and hard to repeat | Seeded demo tools plus isolated sandbox patches; live mutations are explicitly blocked |
| Keep workflow behavior repeatable | Ollama-only behavior | A local model can be unavailable and outputs can vary | Ollama for dynamic analysis, with a deterministic sandbox fallback |
| Prevent common tool misuse | Free-form shell commands | Shell access is difficult to constrain and audit | Named tools with allowlisted arguments and role policies |
| Track role activity | Usernames only | No access or accountability boundary | Signed expiring sessions, role checks, case ownership, and actor-attributed events |
| Persist cases | Browser-only state | Data is lost across sessions and not shared by roles | PostgreSQL with local JSON fallback |
| Create external review artifacts | Push a branch or open a PR automatically | The assignment requires human control and the demo has no approved production repository | Create an issue only in one configured private repository after engineer approval |
| Measure behavior | One scripted end-to-end demo | Scripted output alone can hide failures | Deterministic tests plus tool authorization and mandatory scenario assertions |

## Live decision boundaries

The repository deliberately distinguishes:

- Implemented: the behavior can be executed against local or seeded resources.
- Human-reviewed: a passing draft or requirement exists and a role user must approve it.
- Not integrated: the behavior is described or designed but has no live external system.

When a live integration is introduced, add a recorded decision here with rejected alternatives and the rollback or failure behavior.
