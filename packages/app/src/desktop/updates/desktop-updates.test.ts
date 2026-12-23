import { compareHostRevision, readForkUpdate } from "./oh-my-paseo";

describe("connected host build", () => {
  it("compares only positive R numbers", () => {
    expect(compareHostRevision(undefined, 10)).toBe("unknown");
    expect(compareHostRevision(-1, 10)).toBe("unknown");
    expect(compareHostRevision(9, 10)).toBe("older");
    expect(compareHostRevision(10, 10)).toBe("same");
    expect(compareHostRevision(11, 10)).toBe("newer");
  });
});

describe("Oh My Paseo releases", () => {
  const release = {
    tag_name: "oh-my-paseo-r10",
    draft: false,
    prerelease: false,
    assets: [
      { name: "Oh-My-Paseo-r10-android.apk", browser_download_url: "https://example.invalid" },
      { name: "Oh-My-Paseo-r10-windows-x64.zip" },
    ],
  };
  it("orders build numbers numerically and only uses this fork's platform assets", () => {
    for (const [target, file] of [
      ["windows", "windows-x64.zip"],
      ["android", "android.apk"],
    ] as const) {
      expect(readForkUpdate(target, release, 9)).toEqual({
        kind: "download",
        revision: 10,
        url:
          "https://github.com/muyouluo/oh-my-paseo/releases/download/oh-my-paseo-r10/Oh-My-Paseo-r10-" +
          file,
      });
      expect(readForkUpdate(target, release, 10)).toEqual({ kind: "current" });
      expect(readForkUpdate(target, release, 11)).toEqual({ kind: "current" });
    }
  });
  it("rejects drafts, prereleases, other tags and missing files", () => {
    for (const patch of [
      { draft: true },
      { prerelease: true },
      { tag_name: "v0.21.1" },
      { assets: [] },
    ])
      expect(() => readForkUpdate("windows", { ...release, ...patch }, 9)).toThrow();
  });
  it("checks only the deployed web version, including on a newer client", () => {
    const web = { product: "Oh My Paseo", revision: 10 };
    expect(readForkUpdate("web", web, 9)).toEqual({ kind: "reload", revision: 10 });
    expect(readForkUpdate("web", web, 11)).toEqual({ kind: "current" });
    expect(() => readForkUpdate("web", release, 9)).toThrow();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

async function loadModuleForPlatform(platform: "web" | "ios" | "android", ohMyPaseoBuild = false) {
  vi.resetModules();
  vi.doMock("react-native", () => ({ Platform: { OS: platform } }));
  vi.doMock("expo-constants", () => ({ default: { expoConfig: { extra: { ohMyPaseoBuild } } } }));
  return import("./desktop-updates");
}

describe("desktop-updates helpers", () => {
  afterEach(() => {
    vi.doUnmock("react-native");
    vi.doUnmock("expo-constants");
    vi.doUnmock("@/desktop/host");
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it.each([true, false])(
    "respects the packaged update policy (ohMyPaseo=%s)",
    async (ohMyPaseo) => {
      vi.doMock("@/desktop/host", () => ({ isElectronRuntime: () => true }));
      const { shouldShowDesktopUpdateSection } = await loadModuleForPlatform("web", ohMyPaseo);
      expect(shouldShowDesktopUpdateSection()).toBe(!ohMyPaseo);
    },
  );

  it("normalizes versions for app-daemon comparisons", async () => {
    const { normalizeVersionForComparison } = await loadModuleForPlatform("web");

    expect(normalizeVersionForComparison(" v0.1.15 ")).toBe("0.1.15");
    expect(normalizeVersionForComparison("0.1.15")).toBe("0.1.15");
    expect(normalizeVersionForComparison(null)).toBeNull();
  });

  it("detects version mismatch after normalization", async () => {
    const { isVersionMismatch } = await loadModuleForPlatform("web");

    expect(isVersionMismatch("v0.1.15", "0.1.15")).toBe(false);
    expect(isVersionMismatch("0.1.15", "0.1.16")).toBe(true);
    expect(isVersionMismatch("0.1.15", null)).toBe(false);
  });

  it("formats display versions with v prefix and unavailable fallback", async () => {
    const { formatVersionWithPrefix } = await loadModuleForPlatform("web");

    expect(formatVersionWithPrefix("0.2.0")).toBe("v0.2.0");
    expect(formatVersionWithPrefix("v0.2.0")).toBe("v0.2.0");
    expect(formatVersionWithPrefix(null)).toBe("\u2014");
  });

  it("parses valid local daemon version result", async () => {
    const { parseLocalDaemonVersionResult } = await loadModuleForPlatform("web");

    expect(parseLocalDaemonVersionResult({ version: "0.1.15", error: null })).toEqual({
      version: "0.1.15",
      error: null,
    });
  });

  it("parses local daemon version error result", async () => {
    const { parseLocalDaemonVersionResult } = await loadModuleForPlatform("web");

    expect(
      parseLocalDaemonVersionResult({ version: null, error: "paseo command not found in PATH" }),
    ).toEqual({
      version: null,
      error: "paseo command not found in PATH",
    });
  });

  it("parses unexpected local daemon version result", async () => {
    const { parseLocalDaemonVersionResult } = await loadModuleForPlatform("web");

    expect(parseLocalDaemonVersionResult(null)).toEqual({
      version: null,
      error: "Unexpected response from version check.",
    });

    expect(parseLocalDaemonVersionResult("not an object")).toEqual({
      version: null,
      error: "Unexpected response from version check.",
    });
  });

  it("trims whitespace in parsed version", async () => {
    const { parseLocalDaemonVersionResult } = await loadModuleForPlatform("web");

    expect(parseLocalDaemonVersionResult({ version: " 0.1.15 ", error: null })).toEqual({
      version: "0.1.15",
      error: null,
    });
  });

  it("builds copyable daemon update diagnostics", async () => {
    const { buildDaemonUpdateDiagnostics } = await loadModuleForPlatform("web");
    const diagnostics = buildDaemonUpdateDiagnostics({
      exitCode: 1,
      stdout: "stdout text",
      stderr: "stderr text",
    });

    expect(diagnostics).toContain("Exit code: 1");
    expect(diagnostics).toContain("STDOUT:\nstdout text");
    expect(diagnostics).toContain("STDERR:\nstderr text");
  });

  it("parses runtime info defensively", async () => {
    const { parseDesktopRuntimeInfo } = await loadModuleForPlatform("web");

    expect(
      parseDesktopRuntimeInfo({
        appVersion: " 0.1.64 ",
        runningUnderARM64Translation: true,
      }),
    ).toEqual({
      appVersion: "0.1.64",
      runningUnderARM64Translation: true,
    });
    expect(parseDesktopRuntimeInfo(null)).toEqual({
      appVersion: null,
      runningUnderARM64Translation: false,
    });
  });

  it("builds the direct Apple Silicon DMG URL from a version", async () => {
    const { buildMacAppleSiliconDownloadUrl } = await loadModuleForPlatform("web");

    expect(buildMacAppleSiliconDownloadUrl("v0.1.64")).toBe(
      "https://github.com/getpaseo/paseo/releases/download/v0.1.64/Paseo-0.1.64-arm64.dmg",
    );
    expect(buildMacAppleSiliconDownloadUrl(null)).toBeNull();
  });

  it("leaves a Nightly's Apple Silicon download to the download page", async () => {
    const { buildMacAppleSiliconDownloadUrl } = await loadModuleForPlatform("web");

    // Older Nightly releases are pruned, so send Nightlies to the download page.
    expect(buildMacAppleSiliconDownloadUrl("0.21.4-nightly.20261214.1")).toBeNull();
  });

  it("links Nightly changes to the installed Nightly tag and falls back to releases while on Stable", async () => {
    const { buildNightlyChangesUrl } = await loadModuleForPlatform("web");

    expect(buildNightlyChangesUrl("0.21.8-nightly.20261218.1")).toBe(
      "https://github.com/getpaseo/paseo/releases/tag/v0.21.8-nightly.20261218.1",
    );
    expect(buildNightlyChangesUrl("v0.21.8-nightly.20261218.1")).toBe(
      "https://github.com/getpaseo/paseo/releases/tag/v0.21.8-nightly.20261218.1",
    );
    expect(buildNightlyChangesUrl("0.21.7")).toBe("https://github.com/getpaseo/paseo/releases");
    expect(buildNightlyChangesUrl(null)).toBe("https://github.com/getpaseo/paseo/releases");
  });

  it("tells a Stable user still running a Nightly that it stays until Stable catches up", async () => {
    const { resolveReleaseChannelStatus } = await loadModuleForPlatform("web");

    expect(resolveReleaseChannelStatus("stable", "0.21.3")).toBe("stable");
    expect(resolveReleaseChannelStatus("nightly", "0.21.3")).toBe("nightly");
    expect(resolveReleaseChannelStatus("nightly", "0.21.4-nightly.20261214.1")).toBe("nightly");
    expect(resolveReleaseChannelStatus("stable", "0.21.4-nightly.20261214.1")).toBe(
      "leavingNightly",
    );
    expect(resolveReleaseChannelStatus("stable", null)).toBe("stable");
  });
});
