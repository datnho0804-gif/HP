// Visual QA + kiểm thử luồng chính (Playwright, Chromium).
//   npm run build && npx next start -p 3200   (terminal 1)
//   node scripts/visual-qa.mjs http://localhost:3200   (terminal 2)
// Ảnh chụp: qa-screenshots/<viewport>/<route>.png — báo cáo: qa-screenshots/report.json
// Cần Playwright có sẵn trên máy (không phải dependency của repo).
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "http://localhost:3200";
const OUT = "qa-screenshots";
const ROUTES = ["/", "/hieu-chinh", "/tinh-mau", "/e-form", "/passport", "/vat-tu", "/may", "/chan-doan", "/tro-ly", "/sao-luu", "/cai-dat"];
const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "1280x800", width: 1280, height: 800 },
];

const report = { base: BASE, flows: [], pages: [], offline: null };
const consoleErrors = [];

function step(name, fn) {
  return async (page) => {
    const t0 = Date.now();
    try {
      await fn(page);
      report.flows.push({ name, ok: true, ms: Date.now() - t0 });
      console.log(`✓ ${name}`);
    } catch (e) {
      report.flows.push({ name, ok: false, error: String(e?.message ?? e).split("\n")[0] });
      console.log(`✗ ${name}: ${String(e?.message ?? e).split("\n")[0]}`);
      await page.screenshot({ path: join(OUT, `fail-${name.replace(/\W+/g, "-")}.png`) }).catch(() => {});
    }
  };
}

const go = (page, path) => page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });

const FLOWS = [
  step("Cài đặt tên kỹ thuật viên", async (page) => {
    await go(page, "/cai-dat");
    await page.getByLabel("Tên kỹ thuật viên").fill("Kỹ sư QA");
    await page.getByRole("button", { name: "Lưu" }).first().click();
    await page.getByRole("button", { name: "Đã lưu" }).first().waitFor();
  }),
  step("Tạo 2 Passport (RC6 Windows, NY3 Linux)", async (page) => {
    await go(page, "/passport");
    for (const [model, serial, cust] of [
      ["RC6", "SN-QA-01", "Nhà máy điều QA"],
      ["NY3", "SN-QA-02", "Nhà máy tiêu QA"],
    ]) {
      await page.getByRole("button", { name: "Thêm passport" }).first().click();
      await page.getByLabel("Mã máy").fill(model);
      await page.getByLabel("Số serial").fill(serial);
      await page.getByLabel("Khách hàng").fill(cust);
      await page.getByRole("button", { name: "Tạo passport" }).click();
      await page.getByText(`S/N ${serial}`).first().waitFor();
    }
  }),
  step("Wizard Windows: xuất luôn → ô nhớ 5 → lưu", async (page) => {
    await go(page, "/hieu-chinh");
    await page.locator("#cal-passport").selectOption({ label: "RC6 · SN-QA-01 · Nhà máy điều QA" });
    await page.getByText("dùng HMI Windows").waitFor();
    await page.getByRole("button", { name: "Bắt đầu hiệu chỉnh" }).click();
    await page.getByRole("button", { name: /Xuất luôn/ }).click();
    await page.getByRole("heading", { name: /Bước 2/ }).waitFor();
    await page.locator("#ctl-song-nen").fill("128");
    await page.locator("#ctl-canh-bien-dau").fill("30");
    await page.locator("#ctl-canh-bien-cuoi").fill("994");
    await page.getByRole("button", { name: "Ô 5 trống" }).click();
    await page.getByRole("button", { name: /Đánh dấu đã bấm "Phân tích thông minh"/ }).click();
    await page.getByRole("button", { name: "Hoàn tất" }).click();
    await page.getByRole("button", { name: "Lưu công thức" }).click();
    await page.getByText("Cđ bộ nhớ — ô 5").waitFor();
  }),
  step("Wizard Linux: Lây nhiễm 17 bị chặn → 4 → Cấu hình → lưu", async (page) => {
    await go(page, "/hieu-chinh");
    await page.locator("#cal-passport").selectOption({ label: "NY3 · SN-QA-02 · Nhà máy tiêu QA" });
    await page.getByRole("button", { name: "Bắt đầu hiệu chỉnh" }).click();
    await page.getByRole("radio", { name: /Sáng/ }).click();
    await page.getByText("Chế độ Sáng = bắn ngược.").waitFor();
    await page.getByRole("button", { name: "Tiếp" }).click();
    await page.locator("#ctl-lay-nhiem").fill("17");
    await page.getByText(/Lây nhiễm.*nằm ngoài dải 0–16/).first().waitFor();
    await page.locator("#ctl-lay-nhiem").fill("4");
    await page.getByRole("button", { name: "Tiếp" }).click();
    await page.getByRole("button", { name: "Tiếp" }).click();
    await page.locator("#ctl-cau-hinh").fill("Điều W320");
    await page.getByRole("button", { name: "Hoàn tất" }).click();
    await page.getByRole("button", { name: "Lưu công thức" }).click();
    await page.getByText("Cấu hình: Điều W320").waitFor();
  }),
  step("Tính mẫu → BB Chạy thử", async (page) => {
    await go(page, "/tinh-mau");
    await page.getByLabel("Sản phẩm", { exact: true }).fill("Hạt điều W320");
    await page.locator("#s-feed").fill("1000");
    await page.locator("#s-feed-def").fill("100");
    await page.locator("#s-acc").fill("500");
    await page.locator("#s-acc-def").fill("5");
    await page.locator("#s-rej").fill("200");
    await page.locator("#s-rej-good").fill("40");
    await page.getByLabel("Có cân toàn mẻ (để tính % thu hồi)").check({ force: true });
    await page.locator("#s-b-feed").fill("10000");
    await page.locator("#s-b-acc").fill("9000");
    await page.locator("#s-b-rej").fill("1000");
    await page.getByText(/97,80\s%/).first().waitFor();
    await page.getByRole("button", { name: "Tạo BB Chạy thử" }).click();
    await page.getByText("Đã tạo nháp Biên bản Chạy thử").waitFor();
  }),
  step("E-Form: hoàn tất BB Chạy thử + văn bản Base.vn", async (page) => {
    await go(page, "/e-form");
    await page.getByRole("button", { name: /Biên bản Chạy thử/ }).first().click();
    await page.getByLabel("Khách hàng", { exact: true }).fill("Nhà máy điều QA");
    await page.getByLabel("Model máy", { exact: true }).fill("RC6");
    await page.getByRole("button", { name: "Hoàn tất" }).click();
    await page.getByText("BIÊN BẢN CHẠY THỬ — Công ty TNHH Thiết bị Công nghệ Hợp Phát").waitFor();
    await page.getByText("Trạng thái: Hoàn tất").waitFor();
  }),
  step("Vật tư: thêm → nạp 5 → xuất dùng 2 → văn bản Xuất lệnh", async (page) => {
    await go(page, "/vat-tu");
    await page.getByRole("radio", { name: "Danh mục vật tư" }).click();
    await page.getByLabel("Mã vật tư").fill("LT-QA");
    await page.getByLabel("Tên vật tư").fill("Van LT (mã QA)");
    await page.getByLabel("Tồn tối thiểu trên xe").fill("3");
    await page.getByRole("button", { name: "Thêm vật tư" }).click();
    await page.getByRole("radio", { name: "Ghi nhật ký" }).click();
    await page.getByLabel("Số lượng").fill("5");
    await page.getByRole("button", { name: "Ghi nhận" }).click();
    await page.getByText(/Đã ghi: Nạp lên xe 5/).waitFor();
    await page.getByRole("radio", { name: "Xuất dùng" }).click();
    await page.getByLabel("Số lượng").fill("2");
    await page.getByLabel("Khách hàng").fill("Nhà máy điều QA");
    await page.getByRole("button", { name: "Ghi nhận" }).click();
    await page.getByText(/Đã ghi: Xuất dùng 2/).waitFor();
    await page.getByRole("radio", { name: "Xuất lệnh" }).click();
    await page.getByText(/1 \| LT-QA \| Van LT \(mã QA\) \| 2 \| cái/).waitFor();
    await page.getByRole("radio", { name: /Tồn trên xe/ }).click();
    await page.getByText("Nạp 5 · Dùng 2 · Trả 0").waitFor();
  }),
  step("Sao lưu: tải JSON + tạo QR", async (page) => {
    await go(page, "/sao-luu");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Tải file JSON" }).click();
    const file = await dl;
    if (!/hopphat-techops-backup-\d{8}-\d{4}\.json$/.test(file.suggestedFilename())) throw new Error(file.suggestedFilename());
    await page.getByRole("radio", { name: "QR ngoại tuyến" }).click();
    await page.getByRole("button", { name: "Tạo mã QR" }).click();
    await page.getByAltText(/Mã QR khung 1\//).waitFor();
  }),
  step("Chẩn đoán: tra Err 4", async (page) => {
    await go(page, "/chan-doan");
    await page.getByLabel("Tra mã lỗi").fill("4");
    await page.getByText("Quá dòng khi chạy ổn định").waitFor();
  }),
  step("Trợ lý: báo rõ khi chưa cấu hình AI", async (page) => {
    await go(page, "/tro-ly");
    await page.getByLabel("Câu hỏi", { exact: true }).fill("Sóng nền chuẩn là bao nhiêu?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await page.getByText(/ANTHROPIC_API_KEY|Không kết nối được/).waitFor();
  }),
];

async function auditPage(page, route, vp) {
  await go(page, route);
  await page.waitForTimeout(250);
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const small = [...document.querySelectorAll("button, a[href], input, select, textarea, [role=radio], [role=tab]")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && el.type !== "checkbox" && el.type !== "file" && (r.height < 40 || r.width < 40);
      })
      .map((el) => `${el.tagName.toLowerCase()}:${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
    return { overflowX: doc.scrollWidth > window.innerWidth + 1, scrollWidth: doc.scrollWidth, smallTargets: small.slice(0, 10), h1: document.querySelector("h1")?.textContent ?? null };
  });
  const dir = join(OUT, vp.name);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${route === "/" ? "trang-chu" : route.slice(1)}.png`);
  await page.screenshot({ path: file, fullPage: true });
  report.pages.push({ route, viewport: vp.name, ...metrics, screenshot: file });
  console.log(`${metrics.overflowX ? "✗" : "✓"} ${vp.name} ${route} overflowX=${metrics.overflowX} smallTargets=${metrics.smallTargets.length}`);
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN", acceptDownloads: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(`${page.url()} ${m.text()}`));
  page.on("pageerror", (e) => consoleErrors.push(`${page.url()} PAGEERROR ${e.message}`));

  for (const f of FLOWS) await f(page);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const r of ROUTES) await auditPage(page, r, vp);
  }

  // Offline: service worker (bản web) phải phục vụ lại trang đã mở.
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await go(page, "/vat-tu");
    await page.waitForTimeout(1500);
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Vật tư trên xe" }).waitFor({ timeout: 8000 });
    const badge = await page.getByRole("status").filter({ hasText: "Offline" }).first().isVisible();
    report.offline = { ok: true, offlineBadge: badge };
    console.log(`✓ Offline reload /vat-tu (badge Offline: ${badge})`);
    await page.screenshot({ path: join(OUT, "offline-vat-tu-390x844.png"), fullPage: true });
  } catch (e) {
    report.offline = { ok: false, error: String(e?.message ?? e).split("\n")[0] };
    console.log(`✗ Offline: ${report.offline.error}`);
  } finally {
    await context.setOffline(false);
  }

  report.consoleErrors = consoleErrors.filter((e) => !/\/api\/ai\/copilot.*503|Failed to load resource.*503/.test(e));
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  await browser.close();
  const failed = report.flows.filter((f) => !f.ok).length + report.pages.filter((p) => p.overflowX).length + (report.offline?.ok ? 0 : 1);
  console.log(`\nFlows ${report.flows.filter((f) => f.ok).length}/${report.flows.length} · pages ${report.pages.length} · console errors ${report.consoleErrors.length} · failed ${failed}`);
  process.exit(failed ? 1 : 0);
})();
