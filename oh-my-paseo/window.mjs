import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

export async function showPairingWindow({ url, password }, check = false) {
  const image = await QRCode.toBuffer(url, { scale: 5, margin: 4 });
  const script = fileURLToPath(new URL("./pair-window.ps1", import.meta.url));
  const args = ["-NoProfile", "-STA", "-File", script];
  if (check) args.push("-Check");
  const exe = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  execFileSync(exe, args, {
    input: JSON.stringify({
      host: new URL(url).hostname,
      image: image.toString("base64"),
      password,
    }),
    stdio: ["pipe", "ignore", "ignore"],
  });
}
