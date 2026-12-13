import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Provider } from "./quota.ts";

const frontend = "Raycast.app/Contents/Resources/macos-app_RaycastDesktopApp.bundle/Contents/Resources/frontend";
const roots = ["/Applications", join(homedir(), "Applications")].map((dir) => join(dir, frontend));

// Service logos are not ours to redistribute, so reuse the ones in the user's copy of Raycast.
// Their location is internal to Raycast. Callers need a fallback for when it changes.
export function serviceIcon(provider: Provider, dirs = roots): string | undefined {
  const prefix = provider.toLowerCase() + "-app-icon-";
  for (const dir of dirs) {
    try {
      const name = readdirSync(dir).find((file) => file.startsWith(prefix) && file.endsWith(".png"));
      if (name) return "data:image/png;base64," + readFileSync(join(dir, name), "base64");
    } catch {
      // Raycast may be installed elsewhere.
    }
  }
}
