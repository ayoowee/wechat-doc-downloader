/**
 * 微信文档结构诊断脚本 · DOM Explorer
 *
 * 当文档类型不是标准 PDF（PPT/Word 等），选择器不同时，
 * 先用此脚本探索 DOM 结构，找出正确的页面选择器。
 *
 * 用法：修改 URL 后运行 npm run diagnose
 */

import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import os from 'os';

const URL = 'https://drive.weixin.qq.com/s?k=ANAAyQcbAAgU0Ex15I#/preview?fileId=s.1970324973013456.753769358Vxl_f.753779930tGGR';

const homedir = os.homedir();
const platform = os.platform();

const CHROME_PATHS = {
  darwin: {
    executable: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    profile: path.join(homedir, 'Library/Application Support/Google/Chrome/Default'),
  },
  win32: {
    executable: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    profile: path.join(homedir, 'AppData/Local/Google/Chrome/User Data/Default'),
  },
  linux: {
    executable: '/usr/bin/google-chrome',
    profile: path.join(homedir, '.config/google-chrome/Default'),
  },
};

const chrome = CHROME_PATHS[platform] || CHROME_PATHS.darwin;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  console.log('═'.repeat(55));
  console.log('  微信文档诊断工具  Diagnostic Tool');
  console.log('═'.repeat(55));

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: false,
      executablePath: chrome.executable,
      userDataDir: chrome.profile,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
      defaultViewport: { width: 1920, height: 1080 },
    });
  } catch (err) {
    console.error('❌ 请先 Cmd+Q 完全关闭 Chrome！');
    process.exit(1);
  }

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  // 网络监控
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  const apiRequests = [];

  cdp.on('Network.requestWillBeSent', (params) => {
    const url = params.request.url;
    if (url.includes('weboffice') || url.includes('drive.weixin.qq.com')) {
      if (!url.match(/\.(js|css|png|svg|woff2?|gif|ico)/)) {
        apiRequests.push({ id: params.requestId, url: url.slice(0, 200), type: params.type });
      }
    }
  });
  cdp.on('Network.responseReceived', (params) => {
    const req = apiRequests.find(r => r.id === params.requestId);
    if (req) {
      req.status = params.response.status;
      req.mimeType = params.response.mimeType;
    }
  });

  console.log('\n📄 打开页面...');
  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });
  console.log('⏳ 等待 20s 完全加载...');
  await sleep(20000);

  // ──── 1. Frames 分析 ────
  console.log('\n' + '─'.repeat(45));
  console.log('📋 Frames 列表');
  console.log('─'.repeat(45));
  const frames = page.frames();
  frames.forEach((f, i) => {
    const url = f.url();
    const label = url.includes('weboffice') ? ' ← 文档引擎' :
                  url.includes('diskpreview') ? ' ← 预览外壳' :
                  url.includes('captcha') ? ' ← 验证码' :
                  url.includes('drive.weixin') ? ' ← 主页面' : '';
    console.log(`  [${i}] ${url.slice(0, 100)}${label}`);
  });

  // ──── 2. 外层页面 ────
  console.log('\n' + '─'.repeat(45));
  console.log('📋 外层页面信息');
  console.log('─'.repeat(45));
  const outerInfo = await page.evaluate(() => ({
    title: document.title,
    bodyClasses: document.body.className?.toString(),
    bodyText: document.body.innerText?.slice(0, 400),
  }));
  console.log(JSON.stringify(outerInfo, null, 2));

  // ──── 3. Weboffice 内部 ────
  const officeFrame = frames.find(f => f.url().includes('weboffice.work.weixin.qq.com/office/'));
  if (!officeFrame) {
    console.log('\n❌ 未找到 Weboffice iframe，请先完成验证码');
    await sleep(30000);
    await browser.close();
    return;
  }

  console.log('\n' + '─'.repeat(45));
  console.log('📋 Weboffice 内部结构');
  console.log('─'.repeat(45));

  const info = await officeFrame.evaluate(() => {
    const r = {};

    // body class（权限信息关键！）
    r.bodyClasses = document.body.className?.toString();

    // Canvas
    r.canvases = Array.from(document.querySelectorAll('canvas'))
      .filter(c => c.getBoundingClientRect().width > 50)
      .map(c => ({
        w: c.width, h: c.height,
        x: Math.round(c.getBoundingClientRect().x),
        y: Math.round(c.getBoundingClientRect().y),
      }));

    // 大图片
    r.largeImages = Array.from(document.querySelectorAll('img'))
      .filter(i => i.getBoundingClientRect().width > 100)
      .slice(0, 5)
      .map(i => ({
        src: i.src?.slice(0, 80),
        display: `${Math.round(i.getBoundingClientRect().width)}x${Math.round(i.getBoundingClientRect().height)}`,
        natural: `${i.naturalWidth}x${i.naturalHeight}`,
      }));

    // 滚动容器
    const scrolls = [];
    document.querySelectorAll('*').forEach(el => {
      if (el.scrollHeight > el.clientHeight + 500 && el.clientHeight > 200) {
        scrolls.push({
          tag: el.tagName,
          cls: el.className?.toString()?.slice(0, 80),
          scrollH: el.scrollHeight,
          clientH: el.clientHeight,
        });
      }
    });
    r.scrollContainers = scrolls.slice(0, 3);

    // 页面容器选择器统计
    r.selectors = {
      '.pdf-page': document.querySelectorAll('.pdf-page').length,
      '.slide': document.querySelectorAll('.slide').length,
      '.section': document.querySelectorAll('.section').length,
      '[class*="page-item"]': document.querySelectorAll('[class*="page-item"]').length,
      '[data-page-num]': document.querySelectorAll('[data-page-num]').length,
    };

    // 工具栏
    r.toolbar = Array.from(document.querySelectorAll(
      'button, [role="button"], [title], [aria-label]'
    ))
      .map(el => el.textContent?.trim() || el.getAttribute('title') || el.getAttribute('aria-label'))
      .filter(t => t && t.length < 30)
      .slice(0, 40);

    // 页面元素结构（取第一个页面为例）
    const firstPage = document.querySelector('.pdf-page, .slide, [class*="page-item"]');
    if (firstPage) {
      r.firstPageHTML = firstPage.outerHTML?.slice(0, 500);
      r.firstPageSize = `${Math.round(firstPage.getBoundingClientRect().width)}x${Math.round(firstPage.getBoundingClientRect().height)}`;
    }

    return r;
  });

  console.log(JSON.stringify(info, null, 2));

  // ──── 4. API 请求 ────
  console.log('\n' + '─'.repeat(45));
  console.log('📋 关键 API 请求');
  console.log('─'.repeat(45));
  const filtered = apiRequests.filter(r => r.status);
  filtered.forEach(r => console.log(`  ${r.status} ${r.mimeType?.slice(0, 25) || ''} ${r.url}`));

  // ──── 5. 总结 ────
  console.log('\n' + '═'.repeat(55));
  console.log('📊 诊断总结');
  console.log('═'.repeat(55));

  const totalPages = Math.max(
    info.selectors['.pdf-page'] || 0,
    info.selectors['.slide'] || 0,
    info.selectors['[class*="page-item"]'] || 0
  );

  console.log(`  总页数:        ${totalPages}`);
  console.log(`  Canvas 数量:   ${info.canvases?.length || 0}`);
  console.log(`  权限标记:      ${info.bodyClasses?.match(/drive_auth_\w+/g)?.join(', ') || '未知'}`);
  console.log(`  建议选择器:    ${info.selectors['.pdf-page'] > 0 ? '.pdf-page' : info.selectors['.slide'] > 0 ? '.slide' : '需手动确认'}`);
  console.log();
  console.log('  下一步: 根据以上信息修改 src/download.js 中的选择器配置');
  console.log('═'.repeat(55));

  await sleep(30000);
  await browser.close();
}

main().catch(err => { console.error('❌', err); process.exit(1); });
