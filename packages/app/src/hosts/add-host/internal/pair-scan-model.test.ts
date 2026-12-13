import { describe, expect, it, vi } from "vitest";
import { DaemonHelloRejectedError } from "@getpaseo/client/internal/daemon-client";
import type { ConnectionLinkImport, LinkPairing } from "@/runtime/host-runtime";
import { openPairScan, type PairScanModel } from "./pair-scan-model";

const LINK = "https://app.paseo.sh/#offer=abc";
const PAIRING: LinkPairing = { submit: async () => ({ status: "cancelled" }) };

/** The host runtime's side of a scan: each import resolves with the next queued outcome. */
function createScanner(outcomes: Array<ConnectionLinkImport | Error>) {
  const imports: string[] = [];
  const connected: string[] = [];
  const scan = openPairScan({
    importConnectionLink: async (link) => {
      imports.push(link);
      const outcome = outcomes.shift();
      if (!outcome) throw new Error("No outcome queued for this import");
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
    onConnected: (serverId) => connected.push(serverId),
  });
  return { scan, imports, connected };
}

async function settled(scan: PairScanModel): Promise<void> {
  await vi.waitFor(() => expect(scan.getState().status).not.toBe("pairing"));
}

describe("openPairScan", () => {
  it("pauses the camera while reading a selected image, then imports exactly once", async () => {
    const { scan, imports, connected } = createScanner([
      { status: "connected", serverId: "srv_photo" },
    ]);
    await scan.readImage(async () => {
      expect(scan.getState().status).toBe("readingImage");
      scan.scan("relay://camera");
      return ["https://example.org", LINK];
    });
    expect(imports).toEqual([LINK]);
    expect(connected).toEqual(["srv_photo"]);
  });

  it("stays on the scan screen when picking is cancelled, rejects ambiguous images and supports retry", async () => {
    const { scan, imports } = createScanner([
      { status: "password_required", link: LINK, pairing: PAIRING },
    ]);
    await scan.readImage(async () => null);
    expect(scan.getState().status).toBe("scanning");
    for (const codes of [[], ["not a pairing code"], [LINK, "relay://another"]]) {
      await scan.readImage(async () => codes);
      expect(scan.getState()).toMatchObject({ status: "stopped", imageFailure: "invalid" });
      scan.scanAgain();
    }
    await scan.readImage(async () => {
      throw new Error("private image path");
    });
    expect(scan.getState()).toEqual({
      status: "stopped",
      error: null,
      imageFailure: "unavailable",
    });
    expect(imports).toEqual([]);
    scan.scanAgain();
    await scan.readImage(async () => [LINK]);
    expect(scan.getState().status).toBe("passwordRequired");
    expect(imports).toEqual([LINK]);
  });

  it("cannot start pairing after the scan view unmounts", async () => {
    const { scan, imports } = createScanner([]);
    const picking = scan.readImage(async () => [LINK]);
    scan.close();
    await picking;
    scan.scan(LINK);
    expect(imports).toEqual([]);
  });
  it("stops scanning after Cancel until the user scans again", async () => {
    const { scan, imports } = createScanner([{ status: "cancelled" }, { status: "cancelled" }]);

    scan.scan(LINK);
    await settled(scan);

    // The code is still in front of the camera.
    scan.scan(LINK);
    scan.scan(LINK);
    await Promise.resolve();
    expect(imports).toEqual([LINK]);
    expect(scan.getState()).toEqual({ status: "stopped", error: null });

    scan.scanAgain();
    scan.scan(LINK);
    await settled(scan);
    expect(imports).toEqual([LINK, LINK]);
  });

  it("starts one attempt per code while pairing, and ignores codes that are not pairing links", async () => {
    const { scan, imports, connected } = createScanner([
      { status: "connected", serverId: "srv_scan" },
    ]);

    scan.scan("https://example.com/not-a-pairing-link");
    expect(scan.getState()).toEqual({ status: "scanning" });

    scan.scan(LINK);
    scan.scan(LINK);
    await settled(scan);

    expect(imports).toEqual([LINK]);
    expect(connected).toEqual(["srv_scan"]);
    scan.scan(LINK);
    expect(imports).toEqual([LINK]);
  });

  it("ends the attempt when the password prompt closes", async () => {
    const { scan, imports } = createScanner([
      { status: "password_required", link: LINK, pairing: PAIRING },
    ]);

    scan.scan(LINK);
    await settled(scan);
    expect(scan.getState()).toEqual({
      status: "passwordRequired",
      passwordRequired: { link: LINK, pairing: PAIRING },
    });
    scan.scan(LINK);

    scan.closePassword();
    scan.scan(LINK);

    expect(scan.getState()).toEqual({ status: "stopped", error: null });
    expect(imports).toEqual([LINK]);
  });

  it("stops with the error when an attempt fails", async () => {
    const { scan, imports } = createScanner([new Error("Server disconnected")]);

    scan.scan(LINK);
    await settled(scan);
    scan.scan(LINK);

    expect(scan.getState()).toEqual({
      status: "stopped",
      error: "Server disconnected",
      helloRejection: null,
      hostName: "host",
    });
    expect(imports).toEqual([LINK]);
  });

  it("stops with structured helloRejection for non-password refusals", async () => {
    const rejection = {
      reason: "pairing_required",
      accepts: ["invite"],
      message: "Re-pair device",
    };
    const { scan, imports } = createScanner([new DaemonHelloRejectedError(rejection)]);

    scan.scan("relay://relay.example:443/srv_alpha?key=AAAA");
    await settled(scan);

    expect(scan.getState()).toEqual({
      status: "stopped",
      error: "Connection refused (pairing_required)",
      helloRejection: rejection,
      hostName: "srv_alpha",
    });
    expect(imports).toEqual(["relay://relay.example:443/srv_alpha?key=AAAA"]);
  });

  it("does not navigate for an attempt that finishes after the screen closed", async () => {
    let finish: (outcome: ConnectionLinkImport) => void = () => {};
    const connected: string[] = [];
    const scan = openPairScan({
      importConnectionLink: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      onConnected: (serverId) => connected.push(serverId),
    });

    scan.scan(LINK);
    scan.close();
    finish({ status: "connected", serverId: "srv_scan" });
    await Promise.resolve();

    expect(connected).toEqual([]);
  });
});
