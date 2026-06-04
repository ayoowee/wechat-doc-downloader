/**
 * 微信文档下载器 · WeChat Doc Downloader v1.0
 *
 * 用途：下载 drive.weixin.qq.com 上的受限文件（无下载按钮，仅预览模式）
 * 原理：WebOffice 将每页渲染为 canvas，逐页 scrollIntoView 触发懒加载后截图，合并为 PDF
 *
 * 使用前：
 *   1. Chrome 中登录微信文档 (drive.weixin.qq.com)
 *   2. 完全关闭 Chrome (Cmd+Q / Alt+F4)
 *   3. npm install
 *
 * 用法：
 *   npm run download
 *   或 node src/download.js
 *
 * 配置：修改下方 URL 和 OUTPUT_FILENAME
 */

import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import os from 'os';

// ╔══════════════════════════════════════════╗
// ║         配  置  区  Configuration        ║
// ╚══════════════════════════════════════════╝

const URL = 'https://drive.weixin.qq.com/s?k=ANAAyQcbAAgU0Ex15I#/preview?fileId=s.1970324973013456.753769358Vxl_f.753779930tGGR';
const OUTPUT_FILENAME = 'downloaded_document.pdf';

// 时间配置（网络慢时可适当调大）
const WAIT_INITIAL = 20000;    // 页面初始加载等待 (ms)
const WAIT_RENDER = 500;      // 每页渲染轮询间隔 (ms)
const MAX_RENDER_RETRIES = 40; // 每页最大等待次数

// ╔══════════════════════════════════════════╗
// ║       自动检测系统路径 (Auto-detect)      ║
// ╚══════════════════════════════════════════╝

const homedir = os.homedir();
const platform = os.platform(); // 'darwin' | 'win32' | 'linux'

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
const OUT_DIR = path.join(os.tmpdir(), 'wechat-doc-downloader', 'slides');

// ╔══════════════════════════════════════════╗
// ║             工  具  函  数               ║
// ╚══════════════════════════════════════════╝

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function cleanDir(dir) {
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

// ╔══════════════════════════════════════════╗
// ║             主  流  程                   ║
// ╚══════════════════════════════════════════╝

async function main() {
  console.log('═'.repeat(55));
  console.log('  微信文档下载器  WeChat Doc Downloader v1.0');
  console.log('═'.repeat(55));

  // 检查 Chrome 可执行文件
  if (!fs.existsSync(chrome.executable)) {
    console.error(`\n❌ 找不到 Chrome: ${chrome.executable}`);
    console.error('   请修改 src/download.js 中的 CHROME_PATHS 配置');
    process.exit(1);
  }

  if (!fs.existsSync(chrome.profile)) {
    console.error(`\n❌ 找不到 Chrome 用户配置: ${chrome.profile}`);
    console.error('   请确保已安装 Chrome 并至少运行过一次');
    process.exit(1);
  }

  cleanDir(OUT_DIR);

  // ──── 1. 启动浏览器 ────
  console.log('\n🚀 启动 Chrome（复用登录态）...');
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: false,
      executablePath: chrome.executable,
      userDataDir: chrome.profile,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--window-size=1920,1080',
        '--disable-background-timer-throttling',
      ],
      defaultViewport: { width: 1920, height: 1080 },
    });
    console.log('   ✅ Chrome 已启动');
  } catch (err) {
    console.error('\n❌ 启动失败！');
    console.error('   请确保：');
    console.error('   1. Chrome 已完全退出 (Cmd+Q / Alt+F4)');
    console.error('   2. 没有其他进程占用 Chrome 用户配置');
    console.error(`   错误: ${err.message}`);
    process.exit(1);
  }

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  // ──── 2. 打开文档 ────
  console.log('\n📄 打开文档页面...');
  console.log(`   URL: ${URL.slice(0, 80)}...`);
  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });

  console.log(`   ⏳ 等待 ${WAIT_INITIAL / 1000}s（让 Weboffice 完全加载，可手动完成验证码）...`);
  await sleep(WAIT_INITIAL);

  // ──── 3. 定位 Weboffice iframe ────
  const frames = page.frames();
  let officeFrame = frames.find(f => f.url().includes('weboffice.work.weixin.qq.com/office/'));

  if (!officeFrame) {
    console.log('   ⚠️  未立即检测到 Weboffice，再等待 10s...');
    await sleep(10000);
    const refreshedFrames = page.frames();
    officeFrame = refreshedFrames.find(f => f.url().includes('weboffice.work.weixin.qq.com/office/'));
  }

  if (!officeFrame) {
    console.error('\n❌ 未找到 Weboffice 渲染引擎');
    console.error('   可能原因：');
    console.error('   1. 需要完成验证码 → 在 Chrome 窗口中手动完成');
    console.error('   2. 登录态过期 → 重新登录微信文档');
    console.error('   3. 链接无效 → 检查 URL 是否正确');
    console.log('\n   ⏰ 保持浏览器 60 秒，请手动操作后重试...');
    await sleep(60000);
    await browser.close();
    return;
  }

  console.log('   ✅ 已定位 Weboffice 渲染引擎');

  // ──── 4. 获取页数 ────
  const pageCount = await officeFrame.evaluate(() => {
    // 尝试多种选择器
    return document.querySelectorAll('.pdf-page').length ||
           document.querySelectorAll('.slide').length ||
           document.querySelectorAll('[class*="page"]:not([class*="page-mount"]):not([class*="page-wrapper"])').length ||
           0;
  });

  if (pageCount === 0) {
    console.error('\n❌ 未检测到页面元素，建议运行诊断脚本: npm run diagnose');
    await browser.close();
    return;
  }

  console.log(`   📊 检测到 ${pageCount} 页`);

  // ──── 5. 逐页截图 ────
  console.log('\n📸 开始逐页截图...\n');
  const screenshots = [];
  const startTime = Date.now();

  for (let i = 1; i <= pageCount; i++) {
    const pageStart = Date.now();
    process.stdout.write(`   [${String(i).padStart(3)}/${pageCount}] `);

    // 5a. 滚动到目标页面
    const scrollResult = await officeFrame.evaluate((idx) => {
      const selectors = ['.pdf-page', '.slide', '[class*="page-item"]'];
      let target = null;
      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        if (els.length >= idx) { target = els[idx - 1]; break; }
      }
      if (!target) return { error: 'element not found' };

      target.scrollIntoView({ block: 'center', behavior: 'instant' });

      return {
        y: target.getBoundingClientRect().y,
        w: target.getBoundingClientRect().width,
        h: target.getBoundingClientRect().height,
        loaded: target.classList.contains('loaded'),
        hasCanvas: !!target.querySelector('canvas'),
        hasImg: !!target.querySelector('img'),
      };
    }, i);

    if (scrollResult.error) {
      console.log(`❌ ${scrollResult.error}`);
      continue;
    }

    // 5b. 等待懒加载渲染
    let rendered = false;
    for (let retry = 0; retry < MAX_RENDER_RETRIES; retry++) {
      await sleep(WAIT_RENDER);

      rendered = await officeFrame.evaluate((idx) => {
        const selectors = ['.pdf-page', '.slide'];
        let target = null;
        for (const sel of selectors) {
          const els = document.querySelectorAll(sel);
          if (els.length >= idx) { target = els[idx - 1]; break; }
        }
        if (!target) return false;

        const canvas = target.querySelector('canvas');
        const img = target.querySelector('img');
        return target.classList.contains('loaded') ||
               (canvas && canvas.width > 100) ||
               (img && img.naturalWidth > 100);
      }, i);

      if (rendered) break;
      if (retry === 5) {
        await officeFrame.evaluate((idx) => {
          const selectors = ['.pdf-page', '.slide'];
          for (const sel of selectors) {
            const els = document.querySelectorAll(sel);
            if (els.length >= idx) {
              els[idx - 1]?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
              break;
            }
          }
        }, i);
      }
    }

    // 5c. 截图
    const filePath = path.join(OUT_DIR, `page_${String(i).padStart(4, '0')}.png`);
    let captured = false;

    try {
      // 尝试对页面容器元素截图
      for (const sel of ['.pdf-page', '.slide']) {
        const el = await officeFrame.$(sel + `:nth-child(${i})`);
        if (el) {
          await el.screenshot({ path: filePath });
          captured = true;
          break;
        }
      }

      if (!captured) {
        // 备选：全页面截图
        await page.screenshot({ path: filePath });
      }

      const sizeKB = (fs.statSync(filePath).size / 1024).toFixed(1);
      const elapsed = ((Date.now() - pageStart) / 1000).toFixed(1);

      if (fs.statSync(filePath).size < 5000) {
        console.log(`⚠️  ${sizeKB}KB (太小, 可能空白) [${elapsed}s]`);
      } else {
        console.log(`✅ ${sizeKB}KB [${elapsed}s]`);
        screenshots.push(filePath);
      }
    } catch (err) {
      console.log(`❌ ${err.message}`);
    }
  }

  const totalTime = ((Date.now() - startTime) / 1000).toFixed(0);
  console.log(`\n📦 有效截图: ${screenshots.length}/${pageCount} (耗时 ${totalTime}s)`);

  if (screenshots.length === 0) {
    console.error('\n❌ 没有任何有效截图，建议运行诊断: npm run diagnose');
    await browser.close();
    return;
  }

  // ──── 6. 合并 PDF ────
  console.log('\n📦 合并成 PDF...');

  const pdfPage = await browser.newPage();
  await pdfPage.setViewport({ width: 1920, height: 1080 });

  const imgTags = screenshots.map(s => {
    const dataUrl = `data:image/png;base64,${fs.readFileSync(s).toString('base64')}`;
    return `<div style="page-break-after:always; width:100%; height:100vh; display:flex; align-items:center; justify-content:center; overflow:hidden;">
      <img src="${dataUrl}" style="max-width:100%; max-height:100%; object-fit:contain;" />
    </div>`;
  }).join('\n');

  await pdfPage.setContent(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      *{margin:0;padding:0;box-sizing:border-box;}
      @page{margin:0;}
    </style></head><body>${imgTags}</body></html>`,
    { waitUntil: 'load', timeout: 120000 }
  );
  await sleep(3000);

  const pdfPath = path.join(homedir, 'Downloads', OUTPUT_FILENAME);
  await pdfPage.pdf({
    path: pdfPath,
    landscape: true,
    printBackground: true,
    margin: { top: '0mm', bottom: '0mm', left: '0mm', right: '0mm' },
  });

  await pdfPage.close();
  await browser.close();

  const pdfSizeMB = (fs.statSync(pdfPath).size / 1024 / 1024).toFixed(2);

  console.log('\n' + '═'.repeat(55));
  console.log('  🎉 下载完成！');
  console.log('═'.repeat(55));
  console.log(`  文件: ${pdfPath}`);
  console.log(`  大小: ${pdfSizeMB} MB`);
  console.log(`  页数: ${screenshots.length}`);
  console.log(`  耗时: ${totalTime}s`);
  console.log('═'.repeat(55));
}

// ╔══════════════════════════════════════════╗
// ║             入  口                       ║
// ╚══════════════════════════════════════════╝

main().catch(err => {
  console.error('\n❌ 未捕获错误:', err);
  process.exit(1);
});
