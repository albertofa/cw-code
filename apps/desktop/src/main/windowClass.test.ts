import { describe, expect, test } from "bun:test";
import { LINUX_WINDOW_CLASS, withWindowClass, type AppNameHost } from "./windowClass";

function fakeHost(initial: string): AppNameHost & { names: string[] } {
  const names = [initial];
  return {
    names,
    getName: () => names[names.length - 1]!,
    setName: (name) => void names.push(name)
  };
}

describe("withWindowClass", () => {
  test("creates the window under the desktop entry's class and restores the app name", () => {
    const host = fakeHost("@cw-code/desktop");
    const seen = withWindowClass(host, "linux", () => host.getName());
    expect(seen).toBe(LINUX_WINDOW_CLASS);
    expect(host.getName()).toBe("@cw-code/desktop");
  });

  test("restores the app name when the window cannot be created", () => {
    const host = fakeHost("@cw-code/desktop");
    expect(() =>
      withWindowClass(host, "linux", () => {
        throw new Error("no display");
      })
    ).toThrow("no display");
    expect(host.getName()).toBe("@cw-code/desktop");
  });

  test("leaves the app name alone outside Linux", () => {
    const host = fakeHost("@cw-code/desktop");
    expect(withWindowClass(host, "win32", () => host.getName())).toBe("@cw-code/desktop");
    expect(host.names).toEqual(["@cw-code/desktop"]);
  });
});
