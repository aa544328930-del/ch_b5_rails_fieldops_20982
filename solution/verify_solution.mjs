import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const WORKSPACE_SRC = path.join(ROOT, "workspace");
const PATCH_PATH = path.join(ROOT, "solution", "fix.patch");
const EVIDENCE_LOG = path.join(ROOT, "evidence", "02_solution_pass.log");
const SCREENSHOTS_DIR = path.join(ROOT, "evidence", "screenshots");

function isAscii(str) {
  return /^[\x00-\x7F]*$/.test(str);
}

function makeSandboxDir(prefix) {
  let base = os.tmpdir();
  let createdLocalBase = false;
  if (!isAscii(base)) {
    base = path.join(path.dirname(ROOT), ".sandbox_tmp");
    fs.mkdirSync(base, { recursive: true });
    createdLocalBase = true;
  }
  const dir = fs.mkdtempSync(path.join(base, prefix));
  return { dir, base, createdLocalBase };
}

function cleanupSandboxDir(info) {
  if (!info) return;
  try {
    fs.rmSync(info.dir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  if (info.createdLocalBase && fs.existsSync(info.base)) {
    try {
      if (fs.readdirSync(info.base).length === 0) fs.rmdirSync(info.base);
    } catch {
      // ignore
    }
  }
}

function copyCleanWorkspace(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const s = path.join(src, entry);
    const d = path.join(dest, entry);
    if (entry === "storage" || entry === "log" || entry === "tmp") {
      fs.mkdirSync(d, { recursive: true });
      const keep = path.join(s, ".keep");
      if (fs.existsSync(keep)) fs.copyFileSync(keep, path.join(d, ".keep"));
      if (entry === "tmp") {
        fs.mkdirSync(path.join(d, "pids"), { recursive: true });
        fs.mkdirSync(path.join(d, "storage"), { recursive: true });
      }
    } else {
      fs.cpSync(s, d, { recursive: true });
    }
  }
}

function runCapture(cmd, args, cwd, envExtra = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...envExtra },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const combined = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
  return { code: res.status ?? 1, output: combined };
}

const bundleCmd = process.platform === "win32" ? "bundle.bat" : "bundle";
const sandboxInfo = makeSandboxDir("fieldops_sol_");

try {
  const sandbox = path.join(sandboxInfo.dir, "workspace");
  copyCleanWorkspace(WORKSPACE_SRC, sandbox);

  const initRes = runCapture("git", ["init", "-q"], sandbox);
  if (initRes.code !== 0) throw new Error(`git init failed: ${initRes.output}`);

  const checkRes = runCapture("git", ["apply", "--check", PATCH_PATH], sandbox);
  if (checkRes.code !== 0) {
    console.error("git apply --check failed:\n" + checkRes.output);
    process.exit(1);
  }

  const applyRes = runCapture("git", ["apply", "--whitespace=nowarn", PATCH_PATH], sandbox);
  if (applyRes.code !== 0) {
    console.error("git apply failed:\n" + applyRes.output);
    process.exit(1);
  }

  const prepRes = runCapture(bundleCmd, ["exec", "rails", "db:prepare"], sandbox, { RAILS_ENV: "test" });
  if (prepRes.code !== 0) {
    console.error("db:prepare failed:\n" + prepRes.output);
    process.exit(1);
  }

  const seedRes = runCapture(bundleCmd, ["exec", "rails", "db:seed"], sandbox, { RAILS_ENV: "test" });
  if (seedRes.code !== 0) {
    console.error("db:seed failed:\n" + seedRes.output);
    process.exit(1);
  }

  const minitestRes = runCapture(bundleCmd, ["exec", "rails", "test"], sandbox, { RAILS_ENV: "test" });
  const pwRes = runCapture(
    process.execPath,
    [
      path.join(ROOT, "verifier", "verify_responsive.mjs"),
      "--target",
      "solution",
      "--workspace-dir",
      sandbox,
      "--screenshots-dir",
      SCREENSHOTS_DIR,
      "--screenshot-prefix",
      "solution",
    ],
    ROOT
  );

  const rubyVer = execSync("ruby -v", { encoding: "utf8" }).trim();
  const nodeVer = execSync("node -v", { encoding: "utf8" }).trim();
  const railsVer = runCapture(bundleCmd, ["exec", "rails", "-v"], sandbox).output.trim();
  const normSandbox = sandbox.replace(/\\/g, "/");
  const sanitize = (txt) => txt.replaceAll(normSandbox, "workspace").replaceAll(sandbox, "workspace");

  const finalCode = minitestRes.code === 0 && pwRes.code === 0 ? 0 : 1;
  const logBody = [
    "# Command: cd workspace && git apply ../solution/fix.patch && RAILS_ENV=test bundle exec rails db:prepare db:seed && bundle exec rails test && node ../verifier/verify_responsive.mjs --target solution",
    `# Environment: ${rubyVer} | ${railsVer} | Node ${nodeVer}`,
    `# Timestamp (UTC): ${new Date().toISOString()}`,
    `# Exit Code: ${finalCode}`,
    "",
    `## 1. Backend Minitest Regression -> exit=${minitestRes.code}`,
    sanitize(minitestRes.output),
    "",
    `## 2. Playwright 3-Viewport Responsive & Offline Verification -> exit=${pwRes.code}`,
    sanitize(pwRes.output),
    "",
  ]
    .join("\n")
    .replace(/\r\n/g, "\n");

  fs.mkdirSync(path.dirname(EVIDENCE_LOG), { recursive: true });
  fs.writeFileSync(EVIDENCE_LOG, logBody, "utf8");
  console.log(logBody);
  process.exit(finalCode);
} finally {
  cleanupSandboxDir(sandboxInfo);
}
