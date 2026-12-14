# Ghost Paper — Frontend Application

Secure, Resilient and Traceable Examination Ecosystem (VertechX 14.0).

This repository is structured as a **pure modular React + TypeScript + Vite frontend** so all team members can pull, push their components or domain modules, and integrate backend services cleanly on GitHub.

## Prerequisites

- **Node.js 20+** (`node -v` to check) and **npm**
- **Python 3.10+** (`python3 --version` / `python --version`) for optional backend/scripting tools
- **Visual Studio Code** (recommended extensions are listed in `.vscode/extensions.json`)

## Running in VS Code

1. Open the project folder in VS Code (**File → Open Folder...**).
2. Open the integrated terminal (**Ctrl+`** / **Cmd+`**) and install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   Or press **F5** (Run & Debug) using **Launch Ghost Paper (Chrome)** / **Launch Ghost Paper (Edge)** to start the server and open the browser automatically.
4. Open `http://localhost:3000` in your browser.

## Python Virtual Environment (`.venv`)

A `.venv` virtual environment is pre-configured for VS Code (`python.venvPath` and `python.terminal.activateEnvironment` in `.vscode/settings.json`).

To create or sync `.venv` from `requirements.txt` on any OS:

```bash
npm run setup:python
```

Or manually:

- **macOS / Linux:**
  ```bash
  python3 -m venv .venv
  source .venv/bin/activate
  pip install -r requirements.txt
  ```
- **Windows (PowerShell):**
  ```powershell
  python -m venv .venv
  .\.venv\Scripts\Activate.ps1
  pip install -r requirements.txt
  ```

## Available Scripts

- `npm run dev` — Start the Vite development server on `http://localhost:3000`
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview the production build locally on port 3000
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`)
- `npm test` — Run domain unit tests (`src/domain/ghostPaperLogic.test.ts`)
- `npm run setup:python` — Create/sync the `.venv` Python environment
- `npm run clean` — Cross-platform clean of `dist/`

## Team Module Ownership & Collaboration

- `src/components/` — Dashboard views, navigation shell, trustee approval UI, centre portal, offline monitoring, audit logs, and settings (**Member 4**).
- `src/domain/` — Pure business rules for quorum verification, balanced paper compilation, 5-gate retrieval eligibility, and <=200-byte payload calculation (`ghostPaperLogic.ts` + unit tests).
- `src/types/ghostPaper.ts` — Shared TypeScript interfaces used across frontend and backend contracts.
- `src/services/api.ts` — Typed API adapter:
  - **Standalone Frontend Mode (Default)**: When `VITE_API_BASE_URL` is empty, all operations persist locally in browser `localStorage` and IndexedDB via `src/services/localFrontendStore.ts` and `src/utils/offlineStore.ts`.
  - **Connected Backend Mode (Member 1)**: Copy `.env.example` to `.env` and set `VITE_API_BASE_URL=https://your-backend-url` to connect every view to Member 1's live backend endpoints without changing UI code.
