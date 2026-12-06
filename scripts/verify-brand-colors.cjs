/* Offline CSS and browser verification. Setup and commands are in docs/brand-colors.md. */
const assert = require('node:assert/strict');
const { execFile, execFileSync } = require('node:child_process');
const { createServer } = require('node:http');
const { readFile, writeFile, mkdir, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { chromium } = require('playwright-core');
const axe = require('axe-core');
const postcss = require('postcss');
const cssTree = require('css-tree');

const repo = path.resolve(__dirname, '..');
const output = path.resolve(process.env.COLOR_REVIEW_DIR || path.join(repo, '_site/brand-color-final'));
const baseline = process.env.COLOR_BASELINE || '2d4b785ed84b0489d96d30beec2982f1ba9b4433';
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const screens = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  compact: { viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
};
const probeSelector = {
  body: 'body', mark: '.site-wordmark', activeNav: '.site-nav [aria-current="page"]',
  footer: '.site-footer a', heading: '.product-hero h1 span', cta: '.primary-cta',
  panelCta: '.download-panel .primary-cta', copy: '.guide-copy-button',
  textarea: '.feedback-form textarea', submit: '.feedback-form button', status: '#feedback-status',
};
const contentTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
};

function hasLiteralColor(property, value) {
  const parsed = cssTree.parse(value, { context: 'value', parseCustomProperty: true });
  const colorProperty = /^(?:--|(?:-webkit-)?(?:background|border|outline|column-rule|box-shadow|text-shadow|text-decoration|text-emphasis|text-stroke|fill|stroke|filter|backdrop-filter|mask)(?:-|$))|color$/i.test(property);
  const colorFunction = cssTree.find(parsed, node => node.type === 'Function' &&
    /(?:^color-mix$|gradient$)/i.test(cssTree.ident.decode(node.name)));
  return Boolean(cssTree.find(parsed, node => {
    if (node.type === 'Hash') return /^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(node.value);
    if (node.type === 'Function') {
      return /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)$/i.test(cssTree.ident.decode(node.name));
    }
    if ((!colorProperty && !colorFunction) || node.type !== 'Identifier') return false;
    const name = cssTree.ident.decode(node.name).toLowerCase();
    return name !== 'transparent' && Boolean(cssTree.lexer.matchType('named-color', { ...node, name }).matched);
  }));
}

function verifyCSS(css) {
  const definitions = new Map();
  const references = new Map();
  const primitives = new Set();
  let colorLiterals = 0;
  const ast = postcss.parse(css);
  ast.walkDecls(decl => {
    const { prop, value, parent, source } = decl;
    const where = `style.css:${source.start.line}`;
    if (/^--(?:palette|color)-/.test(prop)) {
      assert(parent.selector === ':root' && parent.parent.type === 'root', `${prop} must be defined globally at ${where}`);
      assert(!definitions.has(prop), `Duplicate ${prop} at ${where}`);
      definitions.set(prop, value);
    }

    if (hasLiteralColor(prop, value)) {
      assert(prop.startsWith('--palette-'), `Color literal outside the palette at ${where}`);
      assert(!primitives.has(value), `Duplicate palette value at ${where}`);
      primitives.add(value);
      colorLiterals++;
    }

    for (const [, token] of value.matchAll(/var\((--(?:palette|color)-[\w-]+)/g)) {
      assert(!token.startsWith('--palette-') || prop.startsWith('--color-'), `Palette token used directly at ${where}`);
      references.set(token, (references.get(token) || 0) + 1);
    }
  });
  for (const token of references.keys()) assert(definitions.has(token), `Undefined ${token}`);
  for (const token of definitions.keys()) assert(references.has(token), `Unused ${token}`);
  assert.equal(definitions.get('--color-brand'), 'var(--palette-berry)');
  return {
    colorLiterals, semanticTokens: [...definitions.keys()].filter(token => token.startsWith('--color-')).length,
    brandColor: definitions.get('--palette-berry'),
  };
}

function verifyLiteralColorCases(css) {
  const rejected = [
    'background: rebeccapurple',
    'background: color-mix(in srgb, RED, white)',
    'background: color-mix(in srgb, var(--color-surface), #fed)',
    'background: color-mix(in srgb, var(--color-surface), rgb(20 30 40))',
    'background: color-mix(in srgb, var(--color-surface), color-mix(in srgb, navy, transparent))',
    'list-style-image: linear-gradient(color-mix(in srgb, red, white), var(--color-background))',
    'background: var(--color-surface, red)',
    'background: color-mix(in srgb, var(--color-surface, red), var(--color-background))',
    String.raw`background: r\65 d`,
  ];
  const accepted = [
    'background: color-mix(in srgb, var(--color-background), transparent)',
    'color: currentColor',
    'outline-color: Highlight',
    'background: url(#fed)',
    'animation-name: red',
    'content: "red"',
  ];
  for (const declaration of rejected) {
    assert.throws(() => verifyCSS(`${css}\n.fixture { ${declaration}; }`), /Color literal outside the palette/, declaration);
  }
  for (const declaration of accepted) {
    assert.doesNotThrow(() => verifyCSS(`${css}\n.fixture { ${declaration}; }`), declaration);
  }
  return { rejected, accepted };
}

async function startPreview(stylesheet) {
  const server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      const relative = decodeURIComponent(pathname.slice(1));
      const target = path.resolve(repo, relative.endsWith('/') || !relative ? relative + 'index.html' : relative);
      if (!target.startsWith(repo + path.sep)) {
        response.writeHead(404).end();
        return;
      }
      const noPage = relative === 'missing-page.html';
      const source = noPage ? path.join(repo, '404.html') : target;
      const body = await readFile(relative === 'style.css' ? stylesheet : source);
      response.writeHead(noPage ? 404 : 200, {
        'Content-Type': contentTypes[path.extname(source)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

async function renderedPage(context, address, origin, feedback = false) {
  const page = await context.newPage();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (feedback && url.hostname === 'challenges.cloudflare.com') {
      return route.fulfill({ contentType: 'application/javascript', body: `
        window.turnstile = {
          render(_element, options) { window.testVerification = options; return 1; },
          reset() {}
        };
      ` });
    }
    return route.abort();
  });
  const response = await page.goto(address, { waitUntil: 'load' });
  assert.equal(response.status(), address.endsWith('missing-page.html') ? 404 : 200);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => {
      image.loading = 'eager';
      return image.decode();
    }));
  });
  return page;
}

async function inspect(page) {
  return page.evaluate(selectors => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function rgb(color, backdrop = [255, 255, 255]) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [red, green, blue, opacity] = canvas.getImageData(0, 0, 1, 1).data;
      const alpha = opacity / 255;
      return [red, green, blue].map((value, i) => value * alpha + backdrop[i] * (1 - alpha));
    }
    function contrast(a, b) {
      const light = channels => channels.reduce((result, n, i) => {
        const channel = n / 255;
        return result + [0.2126, 0.7152, 0.0722][i] *
          (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      }, 0);
      const values = [light(a), light(b)].sort((x, y) => x - y);
      return (values[1] + 0.05) / (values[0] + 0.05);
    }
    function background(element) {
      for (let target = element; target; target = target.parentElement) {
        const color = getComputedStyle(target).backgroundColor;
        if (color !== 'rgba(0, 0, 0, 0)') return color;
      }
      return 'rgb(255, 255, 255)';
    }
    const values = Object.fromEntries(Object.entries(selectors).flatMap(([name, selector]) => {
      const element = document.querySelector(selector);
      if (!element) return [];
      const style = getComputedStyle(element);
      const outside = rgb(background(element.parentElement));
      const fill = background(element);
      const fillRGB = rgb(fill, outside);
      const result = {
        color: style.color, background: fill, border: style.borderTopColor,
        outline: style.outline, shadow: style.boxShadow, transform: style.transform,
        textContrast: contrast(rgb(style.color, fillRGB), fillRGB),
        borderContrast: contrast(rgb(style.borderTopColor, outside), outside),
        focusContrast: contrast(rgb(style.outlineColor, outside), outside),
      };
      const highlight = style.getPropertyValue('--color-brand-highlight').trim();
      if (name === 'heading' && highlight) {
        const tint = rgb(highlight, fillRGB);
        result.highlightContrast = contrast(rgb(style.color, tint), tint);
      }
      return [[name, result]];
    }));
    const images = [...document.images].map(image => {
      const bounds = image.getBoundingClientRect();
      return {
        src: new URL(image.currentSrc).pathname, alt: image.alt,
        width: image.naturalWidth, height: image.naturalHeight,
        renderedWidth: bounds.width, renderedHeight: bounds.height, filter: getComputedStyle(image).filter,
      };
    });
    return {
      values, images, width: document.documentElement.clientWidth,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      hrefs: [...document.links].map(link => link.getAttribute('href')),
    };
  }, probeSelector);
}

async function runAxe(page) {
  return page.evaluate(async ({ source, tags }) => {
    (0, eval)(source);
    const result = await window.axe.run({ runOnly: { type: 'tag', values: tags } });
    const rules = items => items.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }));
    return { violations: rules(result.violations), manual: rules(result.incomplete) };
  }, { source: axe.source, tags: axeTags });
}

async function keyboardFocus(page, selector) {
  const target = page.locator(selector).first();
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(element => element === document.activeElement)) {
      assert(await target.evaluate(element => element.matches(':focus-visible')), `${selector} misses a keyboard indicator`);
      await page.waitForFunction(focusSelector => {
        const element = document.querySelector(focusSelector);
        const box = element.getBoundingClientRect();
        const point = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return element === document.activeElement && point && element.contains(point);
      }, selector, { timeout: 2000 });
      return;
    }
  }
  throw new Error(`Could not reach ${selector} by keyboard`);
}

async function capture(browser, origins, routes) {
  const records = [];
  const baselineViews = new Map();
  for (const [version, origin] of Object.entries(origins)) {
    for (const [screen, options] of Object.entries(screens)) {
      const snapshots = screen === 'desktop' || screen === 'mobile';
      if (version === 'before' && !snapshots) continue;
      const context = await browser.newContext({ ...options, deviceScaleFactor: 1 });
      const folder = path.join(output, 'screenshots', version, screen);
      if (snapshots) await mkdir(folder, { recursive: true });
      try {
        async function checkPage([slug, route]) {
          const page = await renderedPage(context, `${origin}/${route}`, origin);
          const data = await inspect(page);
          assert(!data.overflow, `${slug} overflows the ${screen} viewport`);
          const key = `${screen}/${slug}`;
          if (snapshots) {
            await page.screenshot({ path: path.join(folder, `${slug}.png`), fullPage: true, animations: 'disabled' });
            if (version === 'before') baselineViews.set(key, data);
            else {
              const old = baselineViews.get(key);
              assert.deepEqual(data.images, old.images, `Image content or geometry changed for ${key}`);
              assert.deepEqual(data.hrefs, old.hrefs, `Links changed for ${key}`);
            }
          }

          const accessibility = snapshots ? await runAxe(page) : null;
          if (version === 'after' && accessibility) assert.equal(accessibility.violations.length, 0, JSON.stringify(accessibility.violations));
          await page.close();
          return { version, screen, slug, ...data, accessibility };
        }
        for (let offset = 0; offset < routes.length; offset += 3) {
          const batch = routes.slice(offset, offset + 3);
          records.push(...await Promise.all(batch.map(checkPage)));
        }
      } finally {
        await context.close();
      }
      console.log(version, screen, routes.length, 'pages');
    }
  }
  return records;
}

async function verifyNavigation(context, origin) {
  const results = [];
  for (const [route, forcedColors] of [['', 'none'], ['guides/', 'none'], ['support/', 'none'], ['', 'active']]) {
    const page = await renderedPage(context, `${origin}/${route}`, origin);
    await page.emulateMedia({ forcedColors });
    const nav = page.locator('.site-nav');
    const current = nav.locator('[aria-current="page"]');
    const links = nav.locator('a:not([aria-current="page"])');
    const styleOf = link => link.evaluate(element => {
      const { color, textDecorationLine, textDecorationStyle, textDecorationThickness } = getComputedStyle(element);
      return { color, line: textDecorationLine, style: textDecorationStyle, thickness: textDecorationThickness };
    });
    const currentStyle = await styleOf(current);
    assert.equal(currentStyle.line, 'underline');
    assert.equal(currentStyle.style, 'solid');
    await current.hover();
    assert.deepEqual(await styleOf(current), currentStyle);
    for (const [index, link] of (await links.all()).entries()) {
      await link.hover();
      const hovered = await styleOf(link);
      assert.deepEqual(await styleOf(current), currentStyle);
      assert.equal(hovered.line, 'underline');
      assert.equal(hovered.style, 'dotted');
      if (forcedColors === 'none') assert.notEqual(hovered.color, currentStyle.color);
      results.push({ route: '/' + route, forcedColors, current: await current.textContent(), currentStyle,
        hovered: await link.textContent(), hoveredStyle: hovered });
      if (!route && index === 0) {
        const folder = path.join(output, 'screenshots/after/desktop');
        await mkdir(folder, { recursive: true });
        await page.locator('.site-header').screenshot({ path: path.join(folder, `home-navigation-hover-${forcedColors}.png`) });
      }
    }
    await page.close();
  }
  return results;
}

async function verifyInteractions(browser, origin) {
  const context = await browser.newContext(screens.desktop);
  try {
    const home = await renderedPage(context, `${origin}/`, origin);
    assert.equal((await inspect(home)).values.heading.highlightContrast >= 3, true);
    const action = home.locator(probeSelector.cta).first();
    const state = async token => {
      // Wait for the transition to reach the resolved token, even on a busy browser.
      await home.waitForFunction(({ selector, token }) => {
        const target = document.querySelector(selector);
        const style = getComputedStyle(target);
        const expected = style.getPropertyValue(token).trim();
        if (!CSS.supports('color', expected)) return false;
        const context = document.createElement('canvas').getContext('2d');
        context.fillStyle = style.backgroundColor;
        const actual = context.fillStyle;
        context.fillStyle = expected;
        return context.fillStyle === actual;
      }, { selector: probeSelector.cta, token }, { timeout: 5000 });
      return (await inspect(home)).values.cta;
    };
    const normal = await state('--color-action');
    await action.hover();
    const hover = await state('--color-action-hover');
    await home.mouse.down();
    const pressed = await state('--color-action-active');
    await home.mouse.move(1, 1);
    await home.mouse.up();
    await keyboardFocus(home, probeSelector.cta);
    const focus = await state('--color-action');
    assert.equal(new Set([normal.background, hover.background, pressed.background]).size, 3);
    assert([normal, hover, pressed, focus].every(check => check.textContrast >= 4.5 && check.borderContrast >= 3));
    assert(focus.outline.includes('solid 2px') && focus.focusContrast >= 3);
    const folder = path.join(output, 'screenshots/after/desktop');
    await mkdir(folder, { recursive: true });
    await home.screenshot({ path: path.join(folder, 'home-focus.png') });

    const article = await renderedPage(context, `${origin}/guides/make-a-cat-astronaut-coloring-page/`, origin);
    await keyboardFocus(article, probeSelector.copy);
    const copy = (await inspect(article)).values.copy;
    assert(copy.outline.includes('solid 2px') && copy.borderContrast >= 3 && copy.focusContrast >= 3 && copy.textContrast >= 4.5);
    await article.reload();
    await article.evaluate(() => {
      navigator.clipboard.writeText = async text => { window.copiedPrompt = text; };
    });
    await article.locator(probeSelector.copy).click();
    const clipboardText = await article.evaluate(() => window.copiedPrompt);
    assert.equal(clipboardText, (await article.locator('#photo-prompt').textContent()).trim());
    assert.equal(await article.locator('#photo-prompt-status').textContent(), 'Prompt copied.');

    const support = await renderedPage(context, `${origin}/support/`, origin, true);
    await keyboardFocus(support, probeSelector.textarea);
    const textarea = (await inspect(support)).values.textarea;
    assert(textarea.outline.includes('solid 2px') && textarea.borderContrast >= 3 && textarea.focusContrast >= 3);
    const send = support.locator(probeSelector.submit);
    assert(await send.isDisabled());
    const disabled = (await inspect(support)).values.submit;
    await send.hover({ force: true });
    await support.waitForTimeout(180);
    const disabledHover = (await inspect(support)).values.submit;
    assert.equal(disabledHover.background, disabled.background);
    assert.equal(disabledHover.transform, 'none');
    const enabledColor = normal.background;
    const sendAttempts = [];
    let status = 500;
    await support.route('https://feedback.happycolorpad.com/', async route => {
      sendAttempts.push(route.request().method());
      await route.fulfill({ status, headers: { 'access-control-allow-origin': origin }, json: { ok: status === 200 } });
    });
    for (const response of [500, 200]) {
      await support.mouse.move(1, 1);
      status = response;
      await support.locator(probeSelector.textarea).fill('Local brand-color verification');
      await support.evaluate(() => window.testVerification.callback('verification-fixture'));
      assert(await send.isEnabled());
      await support.waitForFunction(color => getComputedStyle(document.querySelector('.feedback-form button')).backgroundColor === color, enabledColor);
      const completed = support.waitForResponse(res => res.url() === 'https://feedback.happycolorpad.com/' && res.status() === response);
      await send.click();
      await completed;
      await support.waitForFunction(() => document.querySelector('.feedback-form button').disabled);
      assert.equal(await support.locator(probeSelector.status).textContent(), response === 200
        ? 'Thanks for sharing your feedback!'
        : 'We couldn’t send your feedback. Please try again.');
      assert((await inspect(support)).values.status.textContrast >= 4.5);
    }
    assert.deepEqual(sendAttempts, ['POST', 'POST']);
    await support.emulateMedia({ forcedColors: 'active' });
    await keyboardFocus(support, probeSelector.textarea);
    const forced = (await inspect(support)).values.textarea.outline;
    assert(forced.includes('solid 2px'));
    const navigation = await verifyNavigation(context, origin);
    return { normal, hover, pressed, focus, copy, textarea, disabled, forced, navigation,
      copyPrompt: 'passed', mockedFeedback: 'failure and success passed' };
  } finally {
    await context.close();
  }
}

async function verifyPropagation(browser, origin, stylesheet, approvedCSS, brandColor) {
  const subset = ['', 'guides/make-a-cat-astronaut-coloring-page/', 'support/', 'whats-new/'];
  const context = await browser.newContext(screens.mobile);
  async function sample() {
    const records = {};
    for (const route of subset) {
      const page = await renderedPage(context, `${origin}/${route}`, origin);
      const data = await inspect(page);
      records['/' + route] = {
        mark: data.values.mark?.color || null, ctaBorder: data.values.cta.border, ctaFill: data.values.cta.background,
        footer: data.values.footer.color, paper: data.values.body.background, imageSources: data.images.map(x => x.src),
      };
      await page.close();
    }
    return records;
  }

  try {
    const before = await sample();
    const approvedBerry = before['/'].mark;
    assert(approvedBerry);
    const testBerry = approvedBerry === 'rgb(39, 92, 80)' ? 'rgb(104, 32, 57)' : 'rgb(39, 92, 80)';
    const ast = postcss.parse(approvedCSS);
    ast.walkDecls('--palette-berry', declaration => {
      assert.equal(declaration.value, brandColor);
      declaration.value = testBerry;
    });
    const testCSS = ast.toString();
    assert.notEqual(testCSS, approvedCSS);
    let mutated;
    try {
      await writeFile(stylesheet, testCSS);
      mutated = await sample();
      for (const [route, colors] of Object.entries(before)) {
        if (colors.mark) assert.equal(colors.mark, approvedBerry);
        assert.equal(colors.ctaBorder, approvedBerry);
        assert.deepEqual(mutated[route], { ...colors, mark: colors.mark && testBerry, ctaBorder: testBerry });
      }
    } finally {
      await writeFile(stylesheet, approvedCSS);
    }
    const restored = await sample();
    assert.deepEqual(restored, before);
    assert.equal(await readFile(stylesheet, 'utf8'), approvedCSS);
    assert.equal(await readFile(path.join(repo, 'style.css'), 'utf8'), approvedCSS);
    return { token: '--palette-berry', before, mutated, restored };
  } finally {
    await context.close();
  }
}

async function lighthouseReport(origins) {
  const executable = process.env.LIGHTHOUSE_BIN;
  assert(executable, 'Set LIGHTHOUSE_BIN to the Lighthouse executable');
  const summary = {};
  for (const [version, origin] of Object.entries(origins)) {
    summary[version] = {};
    for (const size of ['mobile', 'desktop']) {
      const reportPath = path.join(output, `lighthouse-${version}-${size}.json`);
      const flags = [
        origin, '--only-categories=performance,accessibility', '--output=json',
        `--output-path=${reportPath}`, `--chrome-path=${chrome}`,
        '--chrome-flags=--headless --no-sandbox', '--quiet',
      ];
      if (size === 'desktop') flags.push('--preset=desktop');
      await promisify(execFile)(executable, flags, { timeout: 120000 });
      const report = JSON.parse(await readFile(reportPath, 'utf8'));
      summary[version][size] = {
        performance: report.categories.performance.score, accessibility: report.categories.accessibility.score,
        lcpMs: report.audits['largest-contentful-paint'].numericValue,
        cls: report.audits['cumulative-layout-shift'].numericValue,
        tbtMs: report.audits['total-blocking-time'].numericValue,
      };
      console.log('Lighthouse', version, size, summary[version][size]);
    }
  }
  return summary;
}

async function main() {
  const approvedCSS = await readFile(path.join(repo, 'style.css'), 'utf8');
  const staticResults = verifyCSS(approvedCSS);
  staticResults.literalColorCases = verifyLiteralColorCases(approvedCSS);
  const sitemap = await readFile(path.join(repo, 'sitemap.xml'), 'utf8');
  const routes = [...sitemap.matchAll(/<loc>https:\/\/www\.happycolorpad\.com\/([^<]*)<\/loc>/g)].map(([, route]) => [
    route.split('/').filter(Boolean).at(-1) || 'home', route,
  ]);
  routes.push(['404', 'missing-page.html']);
  assert(routes.length > 1);
  await mkdir(output, { recursive: true });
  const scratch = await mkdtemp(path.join(tmpdir(), 'colorpad-color-check-'));
  const beforeFile = path.join(scratch, 'before.css');
  const afterFile = path.join(scratch, 'after.css');
  let before, after, browser;
  try {
    await writeFile(beforeFile, execFileSync('git', ['show', `${baseline}:style.css`], { cwd: repo }));
    await writeFile(afterFile, approvedCSS);
    before = await startPreview(beforeFile);
    after = await startPreview(afterFile);
    const origins = { before: before.origin, after: after.origin };
    if (process.argv.includes('--lighthouse-only')) {
      const lighthouse = await lighthouseReport(origins);
      await writeFile(path.join(output, 'lighthouse-summary.json'), JSON.stringify(lighthouse, null, 2));
      return;
    }
    browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
    const interactions = await verifyInteractions(browser, after.origin);
    const propagation = await verifyPropagation(browser, after.origin, afterFile, approvedCSS, staticResults.brandColor);
    console.log('Interactive states and restored cross-page propagation passed.');
    const rows = await capture(browser, origins, routes);
    await writeFile(path.join(output, 'browser-results.json'),
      JSON.stringify({ baseline, chromium: browser.version(), staticResults, rows, interactions, propagation }, null, 2));
    console.log('Static colors and page checks passed.');
  } finally {
    if (browser) await browser.close();
    if (before) before.server.close();
    if (after) after.server.close();
    await rm(scratch, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
