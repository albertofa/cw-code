export const LINUX_WINDOW_CLASS = "cw-code";

export interface AppNameHost {
  getName(): string;
  setName(name: string): void;
}

/**
 * Electron takes a window's X11 `WM_CLASS` from `app.getName()` when the window is created and
 * ignores the `--class` switch. The packaged name is the workspace name (`@cw-code/desktop`),
 * which matches no desktop entry, so docks and taskbars show the window without its icon.
 *
 * The name is swapped only while the window is created: it also names the user data folder and
 * the keyring entry `safeStorage` reads, and those must stay where they are.
 */
export function withWindowClass<T>(host: AppNameHost, platform: NodeJS.Platform, create: () => T): T {
  if (platform !== "linux") return create();
  const name = host.getName();
  if (name === LINUX_WINDOW_CLASS) return create();
  host.setName(LINUX_WINDOW_CLASS);
  try {
    return create();
  } finally {
    host.setName(name);
  }
}
