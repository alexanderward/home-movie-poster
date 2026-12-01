# AI Agent Documentation

## Table of contents

- [Codex](codex.md)
- [Claude Code](claude.md)
- [Repository agent index](../../AGENTS.md)
- [Documentation home](../README.md)

## Shared conventions

- Begin with [AGENTS.md](../../AGENTS.md) and follow its links selectively.
- Preserve user work and avoid unrelated rewrites.
- Keep secrets and machine-local settings out of version control.
- Verify changes with the narrowest relevant checks, then broader checks when warranted.
- Update documentation indexes whenever the documentation tree changes.

## Local Docker handoff

If this checkout is running the manual-build Docker Compose stack, always rebuild the image and
recreate the containers before handing off an editing task. Run this from the repository root:

```sh
docker compose --env-file .env -f docker/compose.yaml up --build --force-recreate -d --wait
```

Wait for Compose to report the stack ready and verify the affected behavior on the running stack
when the task changes runtime behavior. A plain container restart reuses the existing image.
For live editing, see the [native development workflow](../development/getting-started.md#live-development).

