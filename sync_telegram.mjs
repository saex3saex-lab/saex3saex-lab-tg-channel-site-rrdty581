#!/usr/bin/env node
/**
 * Синхронизирует посты, фото графиков, реакции, превью ссылок и аватар
 * из публичного Telegram-канала (https://t.me/s/<username>) в public/data/posts.json.
 * Сохраняет локально добавленные интерактивные графики, тесты и комментарии.
 *
 * Запуск:
 *   TG_CHANNEL=rrdty581 npm run sync:tg
 *   node scripts/sync_telegram.mjs rrdty581 --fresh
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'public', 'data', 'posts.json');
const MEDIA_DIR = path.join(ROOT, 'public', 'media');

const args = process.argv.slice(2);
const isFresh = args.includes('--fresh');
const positional = args.find((a) => !a.startsWith('--'));
const channelUsername = (process.env.TG_CHANNEL || positional || 'rrdty581').replace(/^@/, '').trim();

if (!channelUsername) {
  console.error('Укажите username публичного канала: TG_CHANNEL=rrdty581 npm run sync:tg');
  process.exit(1);
}

function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#039;', "'")
    .replaceAll('&nbsp;', ' ');
}

function parseViews(raw) {
  if (!raw) return 0;
  const s = raw.trim().toUpperCase();
  if (s.endsWith('K')) return Math.round(parseFloat(s) * 1000);
  if (s.endsWith('M')) return Math.round(parseFloat(s) * 1_000_000);
  return parseInt(s.replace(/\s+/g, ''), 10) || 0;
}

function extractTags(html, hasMedia) {
  const text = decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
  const tags = new Set();

  // Explicit #hashtags
  for (const m of text.matchAll(/#([\p{L}\p{N}_-]{2,32})/gu)) {
    tags.add(m[1].toLowerCase());
  }

  // Auto-detect trading instruments / pairs like AUD/JPY, BTC/USD, XAU/USD
  for (const m of text.matchAll(/\b([A-Z]{3}\/[A-Z]{3})\b/g)) {
    tags.add(m[1]);
  }

  // Auto-detect direction if present in setup posts
  if (/\b(?:Short|Sell|Шорт)\b/i.test(text) && !/\b(?:Buy|Long|Лонг)\b/i.test(text)) {
    tags.add('Sell');
  } else if (/\b(?:Buy|Long|Лонг)\b/i.test(text) && !/\b(?:Short|Sell|Шорт)\b/i.test(text)) {
    tags.add('Buy');
  }

  if (hasMedia) {
    tags.add('график');
  }

  return [...tags];
}

function cleanTelegramHtml(rawHtml) {
  let html = rawHtml
    // Preserve native emoji characters inside Telegram's <i class="emoji"><b>...</b></i>
    .replace(/<i class="emoji"[^>]*><b>(.*?)<\/b><\/i>/gis, '$1')
    .replace(/<i class="emoji"[^>]*>(.*?)<\/i>/gis, '$1')
    .replace(/<a[^>]*href="\?q=%23[^"]*"[^>]*>(#[^<]+)<\/a>/gi, '<span class="inline-tag">$1</span>')
    .trim();

  const paragraphs = html
    .split(/(?:<br\s*\/?>\s*){2,}/i)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^<(?:blockquote|pre|p|ul|ol)/i.test(p) ? p : `<p>${p}</p>`));

  return paragraphs.join('');
}

function parseReactions(block) {
  const reactions = [];
  for (const m of block.matchAll(/<span class="tgme_reaction[^"]*">(.*?)<\/span>/gs)) {
    const inner = m[1]
      .replace(/<i class="emoji"[^>]*><b>(.*?)<\/b><\/i>/gis, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();
    const match = inner.match(/^([^\d\s]+)\s*(\d[\d.,KMk]*)$/);
    if (match) {
      reactions.push({ emoji: match[1], count: parseViews(match[2]) || 1 });
    }
  }
  return reactions;
}

function parseLinkPreview(block) {
  const url = block.match(/<a class="tgme_widget_message_link_preview"[^>]*href="([^"]+)"/)?.[1];
  if (!url) return undefined;
  const siteName = decodeHtmlEntities(
    (block.match(/link_preview_site_name[^>]*>(.*?)<\/div>/s)?.[1] || '').replace(/<[^>]+>/g, '').trim()
  );
  const title = decodeHtmlEntities(
    (block.match(/link_preview_title[^>]*>(.*?)<\/div>/s)?.[1] || '').replace(/<[^>]+>/g, '').trim()
  );
  const description = decodeHtmlEntities(
    (block.match(/link_preview_description[^>]*>(.*?)<\/div>/s)?.[1] || '').replace(/<[^>]+>/g, '').trim()
  );
  if (!title && !description) return undefined;
  return { url, siteName: siteName || undefined, title: title || undefined, description: description || undefined };
}

async function downloadImage(url, fileBaseName) {
  try {
    await fs.mkdir(MEDIA_DIR, { recursive: true });
    const res = await fetch(url);
    if (!res.ok) return url;
    const ct = res.headers.get('content-type') || '';
    const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
    const fileName = `${fileBaseName}.${ext}`;
    const filePath = path.join(MEDIA_DIR, fileName);
    const buffer = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(filePath, buffer);
    return `./media/${fileName}`;
  } catch {
    return url;
  }
}

async function fetchChannelPages(username, maxPages = 10) {
  const pages = [];
  let nextUrl = `https://t.me/s/${username}`;
  const seen = new Set();

  for (let p = 0; p < maxPages && nextUrl && !seen.has(nextUrl); p++) {
    seen.add(nextUrl);
    const res = await fetch(nextUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TGChannelSiteSync/1.1)' }
    });
    if (!res.ok) {
      throw new Error(`Telegram вернул HTTP ${res.status} для ${nextUrl}. Убедитесь, что канал публичный.`);
    }
    const html = await res.text();
    pages.push(html);

    const beforeHref = html.match(/tme_messages_more[^>]*href="([^"]+)"/)?.[1];
    if (beforeHref) {
      nextUrl = beforeHref.startsWith('http') ? beforeHref : `https://t.me${beforeHref}`;
    } else {
      nextUrl = null;
    }
  }
  return pages;
}

async function main() {
  console.log(`Загрузка ленты https://t.me/s/${channelUsername} ...`);
  const pages = await fetchChannelPages(channelUsername);
  const firstPage = pages[0];

  const titleMatch = firstPage.match(/<div class="tgme_channel_info_header_title"[^>]*>.*?<span[^>]*>(.*?)<\/span>/s);
  const descMatch = firstPage.match(/<div class="tgme_channel_info_description"[^>]*>(.*?)<\/div>/s);
  const subsMatch = firstPage.match(/<span class="counter_value">([^<]+)<\/span>\s*<span class="counter_type">subscribers/i);
  const avatarUrl = firstPage.match(/tgme_page_photo_image[^>]*>\s*<img[^>]*src="([^"]+)"/s)?.[1];

  let localAvatar;
  if (avatarUrl) {
    localAvatar = await downloadImage(avatarUrl, 'channel-avatar');
  }

  let existing = { channel: {}, posts: [] };
  try {
    existing = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
  } catch {}

  const sameChannel =
    !isFresh &&
    existing.channel?.handle &&
    existing.channel.handle.replace(/^@/, '').toLowerCase() === channelUsername.toLowerCase();

  const existingById = new Map(sameChannel ? (existing.posts || []).map((p) => [Number(p.id), p]) : []);

  let syncedCount = 0;

  for (const pageHtml of pages) {
    const blocks = pageHtml.split('<div class="tgme_widget_message_wrap').slice(1);

    for (const block of blocks) {
      if (block.includes('service_message')) continue;

      const idMatch = block.match(/data-post="[^/]+\/(\d+)"/);
      if (!idMatch) continue;
      const id = Number(idMatch[1]);

      const dateMatch = block.match(/<time[^>]*datetime="([^"]+)"/);
      const date = dateMatch ? dateMatch[1] : new Date().toISOString();

      const viewsMatch = block.match(/<span class="tgme_widget_message_views">([^<]+)<\/span>/);
      const views = parseViews(viewsMatch?.[1]);

      const textMatch = block.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>(.*?)<\/div>/s);
      const html = textMatch ? cleanTelegramHtml(textMatch[1]) : '';

      const photoUrls = [
        ...block.matchAll(/tgme_widget_message_photo_wrap[^>]*style="[^"]*background-image:url\('([^']+)'\)/g)
      ].map((m) => m[1]);

      const media = [];
      for (let i = 0; i < photoUrls.length; i++) {
        const localUrl = await downloadImage(photoUrls[i], `post-${id}-${i + 1}`);
        media.push({ url: localUrl, caption: `График / изображение к посту #${id}` });
      }

      const linkPreview = parseLinkPreview(block);
      const reactions = parseReactions(block);

      if (!html && !media.length && !linkPreview) continue;

      const prev = existingById.get(id) || {};
      existingById.set(id, {
        ...prev,
        id,
        date,
        views: views || prev.views || 0,
        telegramPostUrl: `https://t.me/${channelUsername}/${id}`,
        tags: extractTags(html, media.length > 0 || Boolean(prev.chart)),
        html: html || prev.html || '',
        media: media.length ? media : prev.media,
        linkPreview: linkPreview || prev.linkPreview,
        // Сохраняем вручную добавленные интерактивные графики, тесты и комментарии
        chart: prev.chart,
        poll: prev.poll,
        comments: prev.comments || [],
        reactions: reactions.length ? reactions : prev.reactions || []
      });
      syncedCount++;
    }
  }

  const posts = [...existingById.values()].sort((a, b) => new Date(b.date) - new Date(a.date));

  const nextData = {
    channel: {
      ...(sameChannel ? existing.channel : {}),
      title: titleMatch
        ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())
        : existing.channel?.title || channelUsername,
      handle: `@${channelUsername}`,
      avatar: localAvatar || (sameChannel ? existing.channel?.avatar : undefined),
      description: descMatch
        ? decodeHtmlEntities(descMatch[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').trim())
        : existing.channel?.description || '',
      telegramUrl: `https://t.me/${channelUsername}`,
      subscribers: subsMatch ? subsMatch[1].trim() : existing.channel?.subscribers || '',
      updatedAt: new Date().toISOString()
    },
    posts
  };

  await fs.mkdir(path.dirname(DATA_PATH), { recursive: true });
  await fs.writeFile(DATA_PATH, `${JSON.stringify(nextData, null, 2)}\n`, 'utf8');
  console.log(`Готово: канал «${nextData.channel.title}» (${nextData.channel.handle}), синхронизировано постов: ${syncedCount}, всего в базе: ${posts.length}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
