import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const site = 'https://atlas.rinshiu.com';
const sitemap = new URL('../dist/sitemap-0.xml', import.meta.url);

async function main() {
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      locale: { type: 'string', default: 'zh' },
      limit: { type: 'string' },
    },
  });
  const { locale, limit } = values;
  if (!['zh', 'en', 'de', 'fr', 'ja', 'all'].includes(locale)) {
    throw new Error('--locale 请选择 zh、en、de、fr、ja 或 all。');
  }
  if (limit !== undefined && (!/^[1-9]\d*$/.test(limit) || !Number.isSafeInteger(Number(limit)))) {
    throw new Error('--limit 需要填写正整数。');
  }

  const maxUrls = limit === undefined ? Infinity : Number(limit);
  const xml = await readFile(sitemap, 'utf8');
  const urls = [];
  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(loc.trim().replaceAll('&amp;', '&'));
    if (url.origin !== site || url.username || url.password) throw new Error('站点地图含有非本站网址。');
    const lang = url.pathname.match(/^\/(en|de|fr|ja)\//)?.[1] ?? 'zh';
    if (locale !== 'all' && lang !== locale) continue;
    urls.push(url.href);
    if (urls.length === maxUrls) break;
  }
  if (!urls.length) throw new Error('没有找到可推送的网址，请检查站点地图。');
  const body = urls.join('\n');
  if (values['dry-run']) {
    console.log(`仅预览（${locale}），共 ${urls.length} 个网址。\n${body}`);
    return;
  }

  const token = process.env.BAIDU_PUSH_TOKEN?.trim();
  if (!token) throw new Error('请设置 BAIDU_PUSH_TOKEN，或使用 --dry-run 预览。');
  // Never log the request URL, raw responses or fetch errors. They may contain the token.
  try {
    const endpoint = `http://data.zz.baidu.com/urls?site=${site}&token=${encodeURIComponent(token)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    console.log(`百度推送结果（${locale}，${urls.length} 个网址，HTTP ${response.status}）`);
    const result = await response.json();
    const escapedToken = JSON.stringify(token).slice(1, -1);
    const output = JSON.stringify(result, null, 2)
      .replaceAll(escapedToken, '[redacted]')
      .replaceAll(encodeURIComponent(token), '[redacted]');
    console.log(output);
    if (!response.ok || result.error || typeof result.success !== 'number') process.exitCode = 1;
  } catch {
    throw new Error('百度推送失败或响应异常，请检查网络和令牌。');
  }
}

main().catch((error) => {
  console.error(error.code === 'ENOENT' ? '找不到 dist/sitemap-0.xml，请先运行 pnpm build。' : error.message);
  process.exitCode = 1;
});
