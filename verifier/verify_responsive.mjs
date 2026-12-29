import { chromium } from "playwright";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const args = {
    target: "workspace",
    workspaceDir: null,
    screenshotsDir: null,
    screenshotPrefix: null,
    reportOut: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--target" && argv[i + 1]) args.target = argv[++i];
    else if (key === "--workspace-dir" && argv[i + 1]) args.workspaceDir = path.resolve(argv[++i]);
    else if (key === "--screenshots-dir" && argv[i + 1]) args.screenshotsDir = path.resolve(argv[++i]);
    else if (key === "--screenshot-prefix" && argv[i + 1]) args.screenshotPrefix = argv[++i];
    else if (key === "--report-out" && argv[i + 1]) args.reportOut = path.resolve(argv[++i]);
  }
  if (!args.screenshotPrefix) args.screenshotPrefix = args.target;
  return args;
}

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
    // Ignore transient Windows file lock if any
  }
  if (info.createdLocalBase && fs.existsSync(info.base)) {
    try {
      if (fs.readdirSync(info.base).length === 0) fs.rmdirSync(info.base);
    } catch {
      // Ignore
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

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function findBrowserExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function launchBrowser() {
  const explicit = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  if (explicit && fs.existsSync(explicit)) {
    return chromium.launch({ executablePath: explicit, headless: true });
  }
  try {
    return await chromium.launch({ headless: true });
  } catch {
    const fallback = findBrowserExecutable();
    if (!fallback) {
      throw new Error("No Playwright Chromium or system Chrome/Edge executable found.");
    }
    return chromium.launch({ executablePath: fallback, headless: true });
  }
}

function runCmdSync(cmd, cwd, envExtra = {}) {
  return execSync(cmd, {
    cwd,
    env: { ...process.env, ...envExtra },
    stdio: "pipe",
    encoding: "utf8",
  });
}

async function waitForHealth(baseUrl, proc, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (proc.exitCode !== null) {
      throw new Error(`Rails server exited prematurely with code ${proc.exitCode}`);
    }
    try {
      const resp = await fetch(`${baseUrl}/up`);
      if (resp.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Rails server at ${baseUrl}/up`);
}

function killServerTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" });
    } else {
      proc.kill("SIGKILL");
    }
  } catch {
    // ignore
  }
}

async function checkElementInteractable(page, selector, viewportWidth) {
  const loc = page.locator(selector).first();
  await loc.waitFor({ state: "visible", timeout: 5000 });
  const box = await loc.boundingBox();
  if (!box) return { ok: false, reason: `${selector} has null boundingBox` };
  if (box.width <= 0 || box.height <= 0) {
    return { ok: false, reason: `${selector} has zero dimensions` };
  }
  if (box.x < -0.5 || box.x + box.width > viewportWidth + 0.5) {
    return {
      ok: false,
      reason: `${selector} clipped outside viewport [0..${viewportWidth}]: x=${box.x.toFixed(1)}, right=${(box.x + box.width).toFixed(1)}`,
      box,
    };
  }
  await loc.scrollIntoViewIfNeeded();
  const afterBox = await loc.boundingBox();
  const cx = afterBox.x + afterBox.width / 2;
  const cy = afterBox.y + afterBox.height / 2;
  const hitOk = await page.evaluate(
    ({ sel, x, y }) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const top = document.elementFromPoint(x, y);
      return Boolean(top && (top === el || el.contains(top) || top.contains(el)));
    },
    { sel: selector, x: cx, y: cy }
  );
  if (!hitOk) {
    const topTag = await page.evaluate(({ x, y }) => {
      const top = document.elementFromPoint(x, y);
      return top ? `${top.tagName}.${top.className}` : "null";
    }, { x: cx, y: cy });
    return {
      ok: false,
      reason: `${selector} obscured at (${cx.toFixed(1)}, ${cy.toFixed(1)}) by ${topTag}`,
      box: afterBox,
    };
  }
  return { ok: true, box: afterBox };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const bundleCmd = process.platform === "win32" ? "bundle.bat" : "bundle";

  let sandboxInfo = null;
  let workspaceDir = args.workspaceDir;

  if (!workspaceDir) {
    sandboxInfo = makeSandboxDir(`fieldops_${args.target}_`);
    workspaceDir = path.join(sandboxInfo.dir, "workspace");
    copyCleanWorkspace(path.join(ROOT, "workspace"), workspaceDir);
    runCmdSync("git init -q", workspaceDir);
    if (args.target === "solution") {
      const patchPath = path.join(ROOT, "solution", "fix.patch");
      runCmdSync(`git apply --whitespace=nowarn "${patchPath}"`, workspaceDir);
    }
  }

  let serverProc = null;
  let browser = null;
  const checks = [];

  const record = (name, passed, detail) => {
    checks.push({ name, passed, detail });
    console.log(`[${passed ? "PASS" : "FAIL"}] ${name}: ${detail}`);
  };

  try {
    const railsEnv = { RAILS_ENV: "test" };
    runCmdSync(`${bundleCmd} exec rails db:prepare`, workspaceDir, railsEnv);
    runCmdSync(`${bundleCmd} exec rails db:seed`, workspaceDir, railsEnv);

    const port = await findFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    serverProc = spawn(
      bundleCmd,
      ["exec", "rails", "server", "-b", "127.0.0.1", "-p", String(port), "-P", path.join(workspaceDir, "tmp", "pids", "verifier.pid")],
      {
        cwd: workspaceDir,
        env: { ...process.env, RAILS_ENV: "test" },
        stdio: ["ignore", "pipe", "pipe"],
        shell: process.platform === "win32",
      }
    );

    await waitForHealth(baseUrl, serverProc);
    browser = await launchBrowser();

    if (args.screenshotsDir) {
      fs.mkdirSync(args.screenshotsDir, { recursive: true });
    }

    // 1. Desktop 1440x900 regression + layout check
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections`, { waitUntil: "networkidle" });
      if (args.screenshotsDir) {
        await page.screenshot({ path: path.join(args.screenshotsDir, `${args.screenshotPrefix}_1440.png`), fullPage: false });
      }
      const metrics = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth;
        const iw = window.innerWidth;
        const minFont = Math.min(
          ...Array.from(document.querySelectorAll("body, p, a, button, td, th, label, input, select")).map((el) =>
            parseFloat(getComputedStyle(el).fontSize || "16")
          )
        );
        return { sw, iw, minFont };
      });
      const newBtnCheck = await checkElementInteractable(page, "#main-new-ticket-btn", 1440);
      const detailCheck = await checkElementInteractable(page, '#inspections_list a[href^="/inspections/"]', 1440);

      // Test create ticket from desktop
      await page.goto(`${baseUrl}/inspections/new`, { waitUntil: "networkidle" });
      await page.fill('input[name="inspection_ticket[ticket_no]"]', "FO-E2E-DESK-1");
      await page.fill('input[name="inspection_ticket[equipment_name]"]', "桌面回归测试机组");
      await page.fill('input[name="inspection_ticket[inspector_name]"]', "王涛");
      await page.click("#submit-inspection-btn");
      await page.waitForURL(/\/inspections\/\d+/, { timeout: 8000 });
      const bodyText = await page.textContent("body");
      const createdOk = bodyText.includes("FO-E2E-DESK-1");

      const ok = metrics.sw <= metrics.iw && metrics.minFont >= 16 && newBtnCheck.ok && detailCheck.ok && createdOk;
      record(
        "desktop_1440_regression",
        ok,
        `scrollWidth=${metrics.sw}/${metrics.iw}, minFont=${metrics.minFont}px, newBtn=${newBtnCheck.ok}, detail=${detailCheck.ok}, created=${createdOk}`
      );
      await ctx.close();
    }

    // 2. Tablet 768x1024 layout & zero overlap
    {
      const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections`, { waitUntil: "networkidle" });
      if (args.screenshotsDir) {
        await page.screenshot({ path: path.join(args.screenshotsDir, `${args.screenshotPrefix}_768.png`), fullPage: false });
      }
      const { sw, iw } = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
      }));
      const newBtnCheck = await checkElementInteractable(page, "#main-new-ticket-btn", 768);
      const detailCheck = await checkElementInteractable(page, '#inspections_list a[href^="/inspections/"]', 768);
      const overlap = await page.evaluate(() => {
        const sb = document.querySelector("#filter-drawer, .filter-sidebar")?.getBoundingClientRect();
        const targets = [
          document.querySelector("#main-new-ticket-btn")?.getBoundingClientRect(),
          document.querySelector("#inspections_list")?.getBoundingClientRect(),
        ].filter(Boolean);
        if (!sb || sb.width === 0 || sb.height === 0 || targets.length === 0) return false;
        return targets.some((t) => !(sb.right <= t.left || sb.left >= t.right || sb.bottom <= t.top || sb.top >= t.bottom));
      });
      const ok = sw <= iw && newBtnCheck.ok && detailCheck.ok && !overlap;
      record(
        "tablet_768_zero_overflow_and_no_overlap",
        ok,
        `scrollWidth=${sw}/${iw}, newBtn=${newBtnCheck.ok}(${newBtnCheck.reason || "ok"}), detail=${detailCheck.ok}(${detailCheck.reason || "ok"}), sidebarOverlap=${overlap}`
      );
      await ctx.close();
    }

    // 3. Mobile 375x812 zero overflow, anti-clipping visibility & >=16px fonts
    {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections`, { waitUntil: "networkidle" });
      if (args.screenshotsDir) {
        await page.screenshot({ path: path.join(args.screenshotsDir, `${args.screenshotPrefix}_375.png`), fullPage: false });
      }
      const metrics = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth;
        const iw = window.innerWidth;
        const minFont = Math.min(
          ...Array.from(document.querySelectorAll("body, p, a, button, td, th, label, input, select")).map((el) =>
            parseFloat(getComputedStyle(el).fontSize || "16")
          )
        );
        return { sw, iw, minFont };
      });
      const links = page.locator('#inspections_list a[href^="/inspections/"]');
      const count = Math.min(await links.count(), 5);
      let allButtonsVisibleInViewport = count > 0;
      let clipReason = "ok";
      for (let i = 0; i < count; i += 1) {
        const l = links.nth(i);
        const vis = await l.isVisible();
        const box = await l.boundingBox();
        if (!vis || !box || box.x < -0.5 || box.x + box.width > 375.5) {
          allButtonsVisibleInViewport = false;
          clipReason = `detail link #${i} vis=${vis} box=${JSON.stringify(box)}`;
          break;
        }
      }
      const newBtnCheck = await checkElementInteractable(page, "#main-new-ticket-btn", 375);
      const ok = metrics.sw <= metrics.iw && metrics.minFont >= 16 && allButtonsVisibleInViewport && newBtnCheck.ok;
      record(
        "mobile_375_zero_overflow_and_anti_clip",
        ok,
        `scrollWidth=${metrics.sw}/${metrics.iw}, minFont=${metrics.minFont}px, visibleDetailButtons=${allButtonsVisibleInViewport}(${clipReason}), newBtn=${newBtnCheck.ok}`
      );
      await ctx.close();
    }

    // 4. Mobile 375x812 touch targets >= 44px
    {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections`, { waitUntil: "networkidle" });
      const targetSelectors = [
        "#new-inspection-btn",
        "#main-new-ticket-btn",
        "#apply-filter-btn",
        '#inspections_list a[href^="/inspections/"]',
        "#inspections_list a.page-link",
      ];
      const violations = [];
      for (const sel of targetSelectors) {
        const loc = page.locator(sel).first();
        if ((await loc.count()) === 0) continue;
        const vis = await loc.isVisible();
        if (!vis) continue;
        const box = await loc.boundingBox();
        if (!box || box.height < 44 || box.width < 44) {
          violations.push(`${sel}=${box ? `${box.width.toFixed(1)}x${box.height.toFixed(1)}` : "null"}`);
        }
      }
      const ok = violations.length === 0;
      record(
        "mobile_375_touch_targets_ge_44px",
        ok,
        ok ? "all primary interactive buttons >= 44x44px" : `undersized targets: ${violations.join(", ")}`
      );
      await ctx.close();
    }

    // 5. Mobile 375x812 Turbo Frame filter + URL query persistence across reload
    {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections`, { waitUntil: "networkidle" });

      const toggleBtn = page.locator("#filter-toggle-btn");
      if ((await toggleBtn.count()) > 0 && (await toggleBtn.isVisible())) {
        const selectVisible = await page.locator('select[name="priority"]').isVisible();
        if (!selectVisible) await toggleBtn.click();
      }

      await page.selectOption('select[name="priority"]', "high");
      await page.click("#apply-filter-btn");
      await page.waitForFunction(() => {
        const text = document.getElementById("inspections_list")?.innerText || "";
        return text.includes("high") && !text.includes("critical");
      }, { timeout: 5000 });

      const urlAfterFilter = page.url();
      const urlHasParam = urlAfterFilter.includes("priority=high");
      await page.reload({ waitUntil: "networkidle" });
      const selectedAfterReload = await page.locator('select[name="priority"]').inputValue();
      const listAfterReload = await page.locator("#inspections_list").innerText();
      const ok = urlHasParam && selectedAfterReload === "high" && listAfterReload.includes("high") && !listAfterReload.includes("critical");
      record(
        "mobile_375_filter_url_persistence",
        ok,
        `urlAfterFilter=${urlAfterFilter}, selectedAfterReload=${selectedAfterReload}`
      );
      await ctx.close();
    }

    // 6. Mobile 375x812 offline draft saving, reload recovery, and online submit persistence
    {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/inspections/new`, { waitUntil: "networkidle" });

      const uniqueTicket = "FO-E2E-OFFLINE-1";
      await page.fill('input[name="inspection_ticket[ticket_no]"]', uniqueTicket);
      await page.fill('input[name="inspection_ticket[equipment_name]"]', "断网草稿测试逆变柜");
      await page.fill('input[name="inspection_ticket[inspector_name]"]', "周航");
      await page.selectOption('select[name="inspection_ticket[priority]"]', "critical");
      await page.fill('input[name="inspection_ticket[temperature_c]"]', "51.4");
      await page.fill('textarea[name="inspection_ticket[notes]"]', "弱网断连草稿恢复验证");

      await ctx.setOffline(true);
      await page.click("#submit-inspection-btn");
      await page.waitForTimeout(500);

      const urlWhileOffline = page.url();
      const stayedOnForm = urlWhileOffline.includes("/inspections/new") && !urlWhileOffline.startsWith("chrome-error://");
      const bodyWhileOffline = stayedOnForm ? await page.textContent("body") : "";
      const hasOfflineNotice = bodyWhileOffline.includes("草稿") || bodyWhileOffline.includes("离线");

      await ctx.setOffline(false);
      let restoredTicket = "";
      let restoredEquip = "";
      let persistedOk = false;
      let clearedAfterSubmit = false;

      if (stayedOnForm) {
        await page.reload({ waitUntil: "networkidle" });
        restoredTicket = await page.locator('input[name="inspection_ticket[ticket_no]"]').inputValue();
        restoredEquip = await page.locator('input[name="inspection_ticket[equipment_name]"]').inputValue();
        if (restoredTicket === uniqueTicket && restoredEquip === "断网草稿测试逆变柜") {
          await page.click("#submit-inspection-btn");
          await page.waitForURL(/\/inspections\/\d+/, { timeout: 8000 });
          const apiResp = await fetch(`${baseUrl}/inspections.json?q=${encodeURIComponent(uniqueTicket)}`);
          const apiData = await apiResp.json();
          persistedOk = apiData.total_count === 1 && apiData.tickets[0]?.ticket_no === uniqueTicket;

          await page.goto(`${baseUrl}/inspections/new`, { waitUntil: "networkidle" });
          const nextFormTicket = await page.locator('input[name="inspection_ticket[ticket_no]"]').inputValue();
          clearedAfterSubmit = nextFormTicket === "";
        }
      }

      const ok = stayedOnForm && hasOfflineNotice && restoredTicket === uniqueTicket && persistedOk && clearedAfterSubmit;
      record(
        "mobile_375_offline_draft_recovery",
        ok,
        `stayedOnForm=${stayedOnForm}, offlineNotice=${hasOfflineNotice}, restored=${restoredTicket === uniqueTicket}, persisted=${persistedOk}, cleared=${clearedAfterSubmit}`
      );
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    killServerTree(serverProc);
    if (process.platform === "win32") await new Promise((r) => setTimeout(r, 350));
    cleanupSandboxDir(sandboxInfo);
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const failedCount = checks.length - passedCount;
  const report = {
    target: args.target,
    total: checks.length,
    passed: passedCount,
    failed: failedCount,
    all_passed: failedCount === 0,
    checks,
  };

  if (args.reportOut) {
    fs.mkdirSync(path.dirname(args.reportOut), { recursive: true });
    fs.writeFileSync(args.reportOut, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  console.log(`\nSUMMARY (${args.target}): ${passedCount}/${checks.length} checks passed, ${failedCount} failed.`);
  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("VERIFIER_ERROR:", err);
  process.exit(2);
});
