import { chromium } from 'playwright';

const baseURL = process.env.NEIS_PERF_URL || 'https://neiscircle.site/';
const devices = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dpr: 1 },
  { name: 'mobile', viewport: { width: 390, height: 844 }, dpr: 2 }
];

const browser = await chromium.launch({ headless: true });
let failed = false;

for (const device of devices) {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.dpr,
    isMobile: device.name === 'mobile',
    hasTouch: device.name === 'mobile',
    serviceWorkers: 'allow'
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];
  page.on('pageerror', error => pageErrors.push({
    name: String(error?.name || 'Error').slice(0, 50),
    message: String(error?.message || '')
      .replace(/https?:\/\/\S+/g, '[url]')
      .replace(/\s+/g, ' ')
      .slice(0, 180)
  }));
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText || 'request_failed';
    failedRequests.push(failure.split(':')[0].slice(0, 70));
  });

  await page.addInitScript(() => {
    window.__neisPerf = { longTasks: [], lcp: 0 };
    try {
      const longObserver = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__neisPerf.longTasks.push(Math.round(entry.duration));
      });
      longObserver.observe({ type: 'longtask', buffered: true });
    } catch (_) {}
    try {
      const lcpObserver = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__neisPerf.lcp = Math.round(entry.startTime);
      });
      lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (_) {}
  });

  const start = Date.now();
  let navigationStatus = 0;
  let loadReached = false;
  try {
    const response = await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    navigationStatus = response?.status() || 0;
    try {
      await page.waitForLoadState('load', { timeout: 30000 });
      loadReached = true;
    } catch (_) {}
    await page.waitForTimeout(2500);
  } catch (error) {
    pageErrors.push('navigation_' + String(error?.name || 'Error'));
  }

  const result = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource');
    const pathOf = value => {
      try {
        const url = new URL(value, location.href);
        return url.origin === location.origin ? url.pathname : url.host;
      } catch (_) { return 'unknown'; }
    };
    const local = resources.filter(item => {
      try { return new URL(item.name).origin === location.origin; }
      catch (_) { return false; }
    });
    const sum = list => list.reduce((total, item) => total + (item.transferSize || 0), 0);
    const sumDecoded = list => list.reduce((total, item) => total + (item.decodedBodySize || 0), 0);
    const paint = performance.getEntriesByType('paint');
    const largest = [...local]
      .sort((a, b) => (b.transferSize || b.decodedBodySize || 0) - (a.transferSize || a.decodedBodySize || 0))
      .slice(0, 10)
      .map(item => ({
        path: pathOf(item.name),
        transferKB: Math.round((item.transferSize || 0) / 1024 * 10) / 10,
        decodedKB: Math.round((item.decodedBodySize || 0) / 1024 * 10) / 10,
        durationMs: Math.round(item.duration)
      }));
    return {
      title: document.title,
      hasAppRoot: !!document.querySelector('#view'),
      resourceCount: resources.length,
      localResourceCount: local.length,
      localTransferKB: Math.round(sum(local) / 1024),
      localDecodedKB: Math.round(sumDecoded(local) / 1024),
      jsTransferKB: Math.round(sum(local.filter(x => pathOf(x.name).endsWith('.js'))) / 1024),
      cssTransferKB: Math.round(sum(local.filter(x => pathOf(x.name).endsWith('.css'))) / 1024),
      imageTransferKB: Math.round(sum(local.filter(x => /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(pathOf(x.name)))) / 1024),
      domContentLoadedMs: navigation ? Math.round(navigation.domContentLoadedEventEnd) : null,
      loadEventMs: navigation ? Math.round(navigation.loadEventEnd) : null,
      ttfbMs: navigation ? Math.round(navigation.responseStart) : null,
      fcpMs: Math.round(paint.find(x => x.name === 'first-contentful-paint')?.startTime || 0),
      lcpMs: window.__neisPerf?.lcp || 0,
      longTaskCount: window.__neisPerf?.longTasks?.length || 0,
      longTaskTotalMs: (window.__neisPerf?.longTasks || []).reduce((a, b) => a + b, 0),
      longTaskMaxMs: Math.max(0, ...(window.__neisPerf?.longTasks || [])),
      largestLocalResources: largest
    };
  }).catch(() => ({}));

  const summary = {
    device: device.name,
    viewport: String(device.viewport.width) + 'x' + String(device.viewport.height),
    status: navigationStatus,
    loadEventReached: loadReached,
    wallTimeMs: Date.now() - start,
    pageErrorCount: pageErrors.length,
    pageErrors: pageErrors.slice(0, 3),
    failedRequestCount: failedRequests.length,
    failureKinds: [...new Set(failedRequests)].slice(0, 5),
    ...result
  };
  let warm = {};
  try {
    const warmStarted = Date.now();
    await page.reload({ waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(500);
    warm = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      const local = resources.filter(item => {
        try { return new URL(item.name).origin === location.origin; }
        catch (_) { return false; }
      });
      return {
        reloadWallMs: navigation ? Math.round(navigation.loadEventEnd) : 0,
        localTransferKB: Math.round(local.reduce((sum,item)=>sum+(item.transferSize||0),0)/1024),
        localDecodedKB: Math.round(local.reduce((sum,item)=>sum+(item.decodedBodySize||0),0)/1024),
        localResourceCount: local.length
      };
    });
    warm.wallTimeMs = Date.now() - warmStarted;
  } catch (error) {
    warm.error = String(error?.name || 'Error');
  }

  console.log('NEIS_PERFORMANCE_RESULT=' + JSON.stringify({ ...summary, warmReload: warm }));
  if (!navigationStatus || navigationStatus >= 500 || !result.hasAppRoot || pageErrors.length) failed = true;
  await context.close();
}

await browser.close();
console.log('NEIS_PERFORMANCE_AUDIT=' + (failed ? 'FAIL' : 'COMPLETE'));
if (failed) process.exitCode = 1;
