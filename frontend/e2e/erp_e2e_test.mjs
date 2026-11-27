/**
 * Automated Real-Browser E2E Test Suite for Smart Manufacturing ERP
 * Runs against live Vite Frontend (http://localhost:3000) & Django + PostgreSQL Backend (http://localhost:8000).
 * Uses Playwright with local Chrome or Microsoft Edge (zero extra browser binary download required).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    // Fallback to local npm npx cache if playwright is not in local node_modules
    const npxCache = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
    if (fs.existsSync(npxCache)) {
      for (const dir of fs.readdirSync(npxCache)) {
        const candidate = path.join(npxCache, dir, 'node_modules', 'playwright');
        if (fs.existsSync(candidate)) {
          return require(candidate);
        }
      }
    }
    throw new Error('Playwright not found. Run: npm install -D playwright');
  }
}

const { chromium } = loadPlaywright();
const BASE_URL = process.env.ERP_FRONTEND_URL || 'http://localhost:3000';

async function launchBrowser() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      // Try next available local browser channel
    }
  }
  return await chromium.launch({ headless: true });
}

async function runE2ETests() {
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors = [];
  const serverErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  const results = [];
  const record = async (name, fn) => {
    const t0 = Date.now();
    await fn();
    const ms = Date.now() - t0;
    results.push({ name, status: 'PASS', ms });
    console.log(`  [PASS] ${name} (${ms}ms)`);
  };

  console.log(`\nRunning Real-Browser E2E Suite against ${BASE_URL}...\n`);

  try {
    await record('1. Login as Admin via Quick-Fill & Verify Dashboard KPIs', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /Admin/i }).click();
      await page.getByRole('button', { name: /Sign In/i }).click();
      await page.waitForURL('**/dashboard', { timeout: 10000 });
      await page.getByText('Total Products').waitFor({ timeout: 10000 });
      await page.getByText('Recent Sales Orders').waitFor({ timeout: 10000 });
    });

    await record('2. Global Command Search (Ctrl+K) Live Query', async () => {
      await page.keyboard.press('Control+k');
      const searchInput = page.getByPlaceholder(/Search products, SKUs/i);
      await searchInput.waitFor({ timeout: 5000 });
      await searchInput.fill('Segun');
      await page.getByText(/Segun/i).first().waitFor({ timeout: 8000 });
      await page.keyboard.press('Escape');
    });

    await record('3. Inventory Workspace & Add Product Modal', async () => {
      await page.getByRole('link', { name: 'Inventory' }).click();
      await page.waitForURL('**/inventory');
      await page.getByRole('button', { name: 'Products' }).click();
      await page.getByRole('button', { name: /Add Product/i }).click();
      await page.getByText(/Create New Product/i).waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: 'Cancel' }).click();
    });

    await record('4. Purchasing Workspace & Create PO Modal', async () => {
      await page.getByRole('link', { name: 'Purchasing' }).click();
      await page.waitForURL('**/purchase-orders');
      await page.getByRole('button', { name: /Create PO/i }).click();
      await page.getByText(/Issue Purchase Order/i).waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: 'Cancel' }).click();
    });

    await record('5. Production Workspace, Live Material Check & SalesOrder/Staff Link', async () => {
      await page.getByRole('link', { name: 'Production' }).click();
      await page.waitForURL('**/production-orders');
      await page.getByRole('button', { name: /New Work Order/i }).click();
      await page.getByText(/Schedule Work Order/i).waitFor({ timeout: 5000 });
      await page.getByText(/Link Sales Order/i).waitFor({ timeout: 5000 });
      await page.getByText(/Assign Staff/i).waitFor({ timeout: 5000 });
      // Select first available BOM to trigger Live Material Check preview
      const bomSelect = page.locator('form select').first();
      const optionCount = await bomSelect.locator('option').count();
      if (optionCount > 1) {
        const val = await bomSelect.locator('option').nth(1).getAttribute('value');
        await bomSelect.selectOption(val);
        await page.getByText(/Live Material Check/i).waitFor({ timeout: 5000 });
      }
      await page.getByRole('button', { name: 'Cancel' }).click();
    });

    await record('6. Sales Workspace & New Sales Order Modal Credit Preview', async () => {
      await page.getByRole('link', { name: 'Sales' }).click();
      await page.waitForURL('**/sales-orders');
      await page.getByRole('button', { name: /New Sales Order/i }).click();
      await page.getByText(/Estimated Order Total/i).waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: 'Cancel' }).click();
    });

    await record('7. Finance Workspace, BDT (৳) P&L & Export CSV', async () => {
      await page.getByRole('link', { name: 'Finance' }).click();
      await page.waitForURL('**/reports');
      await page.getByRole('button', { name: /Export P&L CSV/i }).waitFor({ timeout: 8000 });
      const bodyText = await page.locator('body').innerText();
      assert.ok(bodyText.includes('৳'), 'Expected BDT (৳) currency symbol on Finance P&L');
    });

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    assert.equal(serverErrors.length, 0, `5xx server errors: ${serverErrors.join('; ')}`);

    console.log(`\nALL ${results.length} REAL-BROWSER E2E TESTS PASSED!\n`);
  } finally {
    await browser.close();
  }
}

runE2ETests().catch((err) => {
  console.error('\n[E2E FAILED]', err);
  process.exit(1);
});

