import js from "@eslint/js";
import factory from "agentic-pdlc/eslint";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/dist-demo/**", "**/node_modules/**", "**/src-tauri/target/**", "**/src-tauri/backend/**", "**/.claude/worktrees/**", "apps/web/public/sw.js", ".venv/**", "test-results/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["scripts/**/*.mjs", "e2e/**/*.ts", "e2e-demo/**/*.ts"], languageOptions: { globals: { process: "readonly", console: "readonly", Buffer: "readonly", document: "readonly" } } },
  ...factory({ timerModules: ["apps/web/src/lib/scheduler.ts"], effectModules: ["apps/web/src/hooks/effects.ts"] }),
);
