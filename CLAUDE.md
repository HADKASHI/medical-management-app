# Medical Management App

Personal medication, authorization and appointment tracker (iPhone PWA). Several people can each have an account, and each sees only their own data ([ADR 0007](docs/adr/0007-separate-accounts-no-sharing.md)). Specs live in `docs/spec/`, terms in `GLOSSARY.md`, decisions in `docs/adr/`.

**This repo is public:** only made-up examples ("Medication A, 30 pills", `user@example.com`) in code, fixtures, issues and commits. No real medical data, employer name, real email addresses or secrets.

## Agent skills

### Issue tracker

GitHub Issues on `HADKASHI/medical-management-app` via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
