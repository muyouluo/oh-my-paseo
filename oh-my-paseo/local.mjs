import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashDaemonPassword, isBearerTokenValidAsync } from "@getpaseo/server/auth";

const root = fileURLToPath(new URL("../", import.meta.url));
export const home = join(process.env.LOCALAPPDATA, "Oh My Paseo", "Web");
const configFile = join(home, "config.json");
const vault = join(home, "pairing.dpapi");
const listen = "127.0.0.1:18371";
const relayHost = process.env.OH_MY_PASEO_RELAY_HOST?.trim().toLowerCase();
const endpoint = relayHost ? relayHost + ":443" : "";
const origin = relayHost ? "https://" + relayHost : "";

function requireRelayHost() {
  if (!relayHost || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(relayHost)) {
    throw new Error("请在 OH_MY_PASEO_RELAY_HOST 中设置自己的中继域名，不含协议、端口或路径。");
  }
}

// Use Windows user-scoped encryption. Secrets never enter the command line.
function dpapi(mode, input) {
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$data=[Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$result=[Security.Cryptography.ProtectedData]::" +
      mode +
      "($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Write([Convert]::ToBase64String($result))",
  ].join("\n");
  const exe = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const output = execFileSync(exe, ["-NoProfile", "-NonInteractive", "-Command", script], {
    input: input.toString("base64"),
    windowsHide: true,
    encoding: "ascii",
  });
  return Buffer.from(output, "base64");
}

export function initialize() {
  requireRelayHost();
  if (existsSync(configFile)) return;
  mkdirSync(home, { recursive: true });
  if (!existsSync(vault)) {
    const value = randomBytes(15).toString("base64url");
    writeFileSync(vault, dpapi("Protect", Buffer.from(value)), { flag: "wx" });
  }
  const password = hashDaemonPassword(dpapi("Unprotect", readFileSync(vault)).toString());
  const config = {
    daemon: {
      listen,
      auth: { password },
      relay: {
        enabled: true,
        endpoint,
        publicEndpoint: endpoint,
        useTls: true,
        publicUseTls: true,
        requireProtectedSecurity: true,
      },
    },
    app: { baseUrl: origin },
    features: {
      webUi: { enabled: true },
      dictation: { enabled: false },
      voiceMode: { enabled: false },
    },
    pluginsEnabled: true,
    plugins: {
      "oh-my-paseo-turns": {
        source: "directory",
        path: join(root, "oh-my-paseo", "turns"),
        enabled: true,
      },
    },
  };
  writeFileSync(configFile, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
}

export function checkConfig() {
  requireRelayHost();
  const { daemon: settings, app } = JSON.parse(readFileSync(configFile, "utf8"));
  const relay = settings?.relay;
  if (
    settings?.listen !== listen ||
    !settings.auth?.password ||
    !relay?.enabled ||
    relay.endpoint !== endpoint ||
    relay.publicEndpoint !== endpoint ||
    !relay.useTls ||
    !relay.publicUseTls ||
    !relay.requireProtectedSecurity ||
    app?.baseUrl !== origin
  ) {
    throw new Error("请核对 Oh My Paseo 的监听地址、密码和中继配置，已保留原配置。");
  }
  return settings.auth.password;
}

export function daemon(action, ...args) {
  const env = { ...process.env, PASEO_HOME: home };
  for (const key of Object.keys(env)) {
    if (
      (key.startsWith("PASEO_") && key !== "PASEO_HOME") ||
      ["CODEX_THREAD_ID", "CODEX_SESSION_ID"].includes(key)
    )
      delete env[key];
  }
  return execFileSync(
    process.execPath,
    [join(root, "packages", "cli", "dist", "index.js"), "daemon", action, "--home", home, ...args],
    { cwd: root, env, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "inherit"] },
  );
}

export async function pairing() {
  const hash = checkConfig();
  const { url, qr } = JSON.parse(daemon("pair", "--json"));
  const offer = new URL(url);
  if (offer.origin !== origin || !offer.hash.startsWith("#offer=")) throw new Error("配对入口异常");
  const password = dpapi("Unprotect", readFileSync(vault)).toString();
  const matched = await isBearerTokenValidAsync({ password: hash, token: password });
  return { url, qr, password: matched ? password : null };
}
