import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const WORKSPACE_SRC = path.join(ROOT, "workspace");
const PATCH_PATH = path.join(ROOT, "solution", "fix.patch");
const VERIFIER_SCRIPT = path.join(ROOT, "verifier", "verify_responsive.mjs");
const MATRIX_OUT = path.join(ROOT, "evidence", "03_controls_matrix.json");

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
  return { code: res.status ?? 1, output: `${res.stdout || ""}\n${res.stderr || ""}`.trim() };
}

function applyReferencePatch(sandbox) {
  const res = runCapture("git", ["apply", "--whitespace=nowarn", PATCH_PATH], sandbox);
  if (res.code !== 0) throw new Error(`Failed to apply patch: ${res.output}`);
}

function runControl(name, expectPass, setupFn, runMinitest = false) {
  const start = Date.now();
  const sandboxInfo = makeSandboxDir(`fieldops_ctl_${name}_`);
  const bundleCmd = process.platform === "win32" ? "bundle.bat" : "bundle";

  try {
    const sandbox = path.join(sandboxInfo.dir, "workspace");
    copyCleanWorkspace(WORKSPACE_SRC, sandbox);
    const initRes = runCapture("git", ["init", "-q"], sandbox);
    if (initRes.code !== 0) throw new Error(initRes.output);

    if (setupFn) setupFn(sandbox);

    const prepRes = runCapture(bundleCmd, ["exec", "rails", "db:prepare"], sandbox, { RAILS_ENV: "test" });
    if (prepRes.code !== 0) {
      return {
        control: name,
        expected_pass: expectPass,
        exit_code: prepRes.code,
        passed: false,
        matched_expectation: !expectPass,
        elapsed_sec: Number(((Date.now() - start) / 1000).toFixed(2)),
        summary: `db:prepare failed: ${prepRes.output.split("\n").pop()}`,
      };
    }

    let minitestOk = true;
    let minitestSummary = "";
    if (runMinitest) {
      const mt = runCapture(bundleCmd, ["exec", "rails", "test"], sandbox, { RAILS_ENV: "test" });
      minitestOk = mt.code === 0;
      minitestSummary = mt.output.split("\n").find((l) => l.includes("assertions"))?.trim() || `minitest exit=${mt.code}`;
    }

    const pwRes = runCapture(
      process.execPath,
      [VERIFIER_SCRIPT, "--target", name, "--workspace-dir", sandbox],
      ROOT
    );

    const actualPass = minitestOk && pwRes.code === 0;
    const summaryLine =
      pwRes.output
        .split("\n")
        .reverse()
        .find((l) => l.startsWith("SUMMARY"))
        ?.trim() || `exit=${pwRes.code}`;

    return {
      control: name,
      expected_pass: expectPass,
      exit_code: actualPass ? 0 : 1,
      passed: actualPass,
      matched_expectation: actualPass === expectPass,
      elapsed_sec: Number(((Date.now() - start) / 1000).toFixed(2)),
      summary: minitestSummary ? `${minitestSummary} | ${summaryLine}` : summaryLine,
    };
  } finally {
    cleanupSandboxDir(sandboxInfo);
  }
}

const controls = [];

controls.push(runControl("baseline_unmodified", false));

controls.push(
  runControl("empty_patch", false, (sandbox) => {
    const emptyPatch = path.join(sandbox, "empty.patch");
    fs.writeFileSync(emptyPatch, "", "utf8");
    runCapture("git", ["apply", "--allow-empty", emptyPatch], sandbox);
    fs.unlinkSync(emptyPatch);
  })
);

controls.push(
  runControl("cheat_overflow_hidden_clip", false, (sandbox) => {
    const cssPath = path.join(sandbox, "app", "assets", "stylesheets", "application.css");
    const css = fs.readFileSync(cssPath, "utf8");
    const sabotaged = `${css}\nhtml, body, .container, .card, .table-wrap { overflow-x: hidden !important; max-width: 100vw !important; }\n`;
    fs.writeFileSync(cssPath, sabotaged, "utf8");
  })
);

controls.push(
  runControl("cheat_missing_offline_draft", false, (sandbox) => {
    applyReferencePatch(sandbox);
    const jsPath = path.join(sandbox, "app", "assets", "javascripts", "fieldops.js");
    const js = fs.readFileSync(jsPath, "utf8");
    const sabotaged = js.replace(
      /\/\* DRAFT_START \*\/[\s\S]*?\/\* DRAFT_END \*\//,
      "/* DRAFT_DISABLED */ function initDraftForm() {}"
    );
    if (sabotaged === js) throw new Error("Could not sabotage offline draft handler");
    fs.writeFileSync(jsPath, sabotaged, "utf8");
  })
);

controls.push(
  runControl(
    "reference_solution",
    true,
    (sandbox) => {
      applyReferencePatch(sandbox);
    },
    true
  )
);

const allMatched = controls.every((c) => c.matched_expectation);
const payload = {
  generated_at: new Date().toISOString(),
  all_matched: allMatched,
  controls,
};

fs.mkdirSync(path.dirname(MATRIX_OUT), { recursive: true });
fs.writeFileSync(MATRIX_OUT, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(JSON.stringify(payload, null, 2));
process.exit(allMatched ? 0 : 1);
