# Working on Sift

Sift helps one owner catch up on personal WhatsApp conversations and reply. Every feature must serve a deliberate communication task. Explain significant architecture, dependency and stack trade-offs to the owner before implementing them.

## Start with the task

- Read [plan.md](plan.md) for the active step and its acceptance checks. Work in small, reviewable increments. Report incomplete checks and blockers.
- For feature scope, interface changes or release boundaries, consult [the roadmap](docs/ROADMAP.md). Check [the decision log](docs/DECISIONS.md) before revisiting behavior, storage or hosting choices.
- For contracts, state transitions or event handling, follow [the architecture](docs/ARCHITECTURE.md). For gateway changes, verify the [Phase 0 evidence](docs/PHASE-0.md) against the pinned image's OpenAPI and actual behavior.
- For authentication, logging, data handling, networking or operations, follow [security requirements](docs/SECURITY.md).

## Hard boundaries

- Work inside this project. Get explicit approval for destructive commands, global installs, remote pushes and production deployment.
- Use fictional data by default. Never connect the owner's primary account. Live authentication requires separate explicit approval and a secondary test account.
- Keep WAHA private behind the API. Keep keys, QR codes, session files, message content and media out of logs, Git and telemetry.
- Treat IDs as opaque. Validate untrusted data at runtime. Never automatically retry a send whose outcome is unknown.

## Finish a change

1. Use strict TypeScript, focused modules and the workspace lockfile. Justify added packages. Expose unsupported behavior honestly.
2. Run relevant tests and available build, lint and type checks. Include responsive browser checks for UI changes. Separate mock, simulated gateway and actual linked-account results. The standard suite must work without a WhatsApp account.
3. Update the active plan and roadmap when status changes. Record consequential decisions and superseded choices in the decision log. Keep [Unreleased](CHANGELOG.md) current.
4. Review the diff for sensitive data and unrelated edits. Commit coherent changes locally. Flag release-worthy work and recommend a major, minor or patch bump with a reason.
