import { checkConfig, daemon, initialize, pairing } from "./local.mjs";

async function presentOffer() {
  const offer = await pairing();
  if (process.argv.includes("--window")) {
    try {
      const { showPairingWindow } = await import("./window.mjs");
      await showPairingWindow(offer);
      return;
    } catch {
      console.warn("配对窗口无法打开，改用终端显示。");
    }
  }
  console.log("仅供本人扫码。请勿转发链接、二维码或密码。");
  console.log(offer.qr || offer.url);
  console.log(offer.password ? "连接密码  " + offer.password : "请输入你设置的密码。");
  if (process.argv.includes("--window") && process.stdin.isTTY) {
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await rl.question("按回车关闭配对窗口。");
    } finally {
      rl.close();
    }
  }
}

const action = process.argv[2];
try {
  if (action === "start" || action === "init") {
    initialize();
    checkConfig();
    if (action === "start") process.stdout.write(daemon("start", "--timeout", "55"));
    else await pairing();
  } else if (action === "stop") {
    process.stdout.write(daemon("stop"));
  } else if (action === "pair") {
    if (!process.stdout.isTTY) throw new Error("仅在本机交互终端显示配对信息。");
    await presentOffer();
  } else {
    throw new Error("Usage: node oh-my-paseo/control.mjs start|stop|pair|init");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
