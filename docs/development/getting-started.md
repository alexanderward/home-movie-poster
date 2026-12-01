# Getting started

## Prerequisites

- Docker Engine with Compose v2
- Python 3.12.8 and `uv` 0.6.6 or newer
- Node 22.23.3 and pnpm 12.11.2 (the setup command can bootstrap pnpm through npm/npx)
- GNU Make

No development container is used.

## Setup

1. Copy `.env.example` to the ignored `.env` file.
2. Change `DJANGO_SECRET_KEY` and add a `TMDB_READ_TOKEN` before deploying.
3. Run `make setup`.
4. Run `make start` for the complete Docker stack.
5. Open `http://localhost/admin` on a phone-sized browser and `http://localhost/display` for the television.

On Windows, set `KALEIDESCAPE_MANUAL_HOST` when Docker Desktop cannot receive multicast discovery.
For editing with live reload, see [Live development](#live-development).

## Start Frame automatically on Windows

Open Docker Desktop once in your Windows account to finish its initial setup and confirm it is
using Linux containers. Prepare `.env` as above and make sure GNU Make for Windows is on `PATH`.
From an administrator PowerShell window in the repository root, register the startup task:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\start-on-windows.ps1 -Install
```

When you sign in after a reboot, the task runs under the Windows account that registered it. It
launches Docker Desktop if needed, waits up to five minutes for its Linux engine to answer, then
runs `make start` from this checkout. The task remains active while `make start` is running.
The task follows your Windows account if you rename the PC. If you configured Windows automatic
sign-in, also update its computer name before restarting.

Run the script without `-Install` to start Frame immediately and see the Make output. Use
`-MakePath` to specify a Windows `make.exe` outside `PATH`, or `-TimeoutSeconds` to change the
Docker wait. The latest startup status is in `.data/windows-startup.log`. You can remove the task
with `Unregister-ScheduledTask -TaskName 'Frame - Start at sign-in'`.

## Docker builds

`make start` runs the built Docker Compose stack on port 80 by default. The Docker image build
runs `pnpm build`, bundles the resulting UI with Django, and runs Django with reload disabled.
Local edits reach this stack after an image rebuild and container recreation. A plain Docker restart
reuses the existing image. An open `/display` page checks for a newly deployed bundle every 30 seconds.
Agents follow the [local Docker handoff](../agents/README.md#local-docker-handoff) before completing edits.

## Live development

Run `make web` for Django on port 8001 and `make client` for Vite on port 5173 in separate
terminals. Open `http://localhost:5173/admin` or `http://localhost:5173/display` for live UI
updates as you save files. Vite proxies API and media requests to Django, which reloads when
Python files change. Run `make monitor` as well when you need live player updates. The native
Django and monitor processes share the local SQLite and media paths from `.env`.

## Verification

Run `make lint`, `make python-types`, `make client-build`, and `make test`. Playwright journeys remain separate because they require a browser install.
