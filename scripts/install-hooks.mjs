// Runs on `pnpm install` (the root's `prepare`): git uses the repository's own hooks, in .githooks
// (pre-push: the typecheck and the tests). Nothing outside a git checkout (a packed tarball, CI's install
// without git) and nothing to undo: it only sets core.hooksPath.
import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
} catch {
  // Not a git checkout, or no git: no hooks.
}
