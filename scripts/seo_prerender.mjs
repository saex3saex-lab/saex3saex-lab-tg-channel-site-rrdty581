import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_SITE_URL =
  'https://saex3saex-lab.github.io/saex3saex-lab-tg-channel-site-rrdty581/';

const ALLOWED_ELEMENTS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'span'
]);

const VOID_ELEMENTS = new Set(['br']);
const ALLOWED_ATTRIBUTES = new Set(['href', 'target', 'rel', 'class']);

export function normalizeSiteUrl(rawUrl = DEFAULT_SITE_URL) {
  const url = String(rawUrl || DEFAULT_SITE_URL).trim();
  return url.endsWith('/') ? url : `${url}/`;
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function escapeXml(text) {
  return escapeHtml(text);
}

function decodeBasicEntities(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/**
 * Defence-in-depth build-time HTML sanitizer matching the client-side allowlist
 * in src/components/sanitizer.js.
 */
export function sanitizePostHtml(rawHtml) {
  if (!rawHtml) return '';

  // Remove dangerous containers with their inner content and HTML comments
  let cleaned = String(rawHtml)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(
      /<\s*(script|style|iframe|object|embed|noscript|template|svg|math)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ''
    );

  // Filter every remaining tag against the allowlist
  cleaned = cleaned.replace(/<(\/?)([a-z][a-z0-9-]*)(\s[^>]*?)?(\s*\/?)>/gi, (_, closing, rawTag, rawAttrs = '', selfClose) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_ELEMENTS.has(tag)) return '';

    if (closing) {
      return VOID_ELEMENTS.has(tag) ? '' : `</${tag}>`;
    }

    const attrs = new Map();
    const attrRe = /([a-z][a-z0-9:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
    let m;
    while ((m = attrRe.exec(rawAttrs))) {
      const attrName = m[1].toLowerCase();
      if (!ALLOWED_ATTRIBUTES.has(attrName)) continue;
      const rawVal = m[2] ?? m[3] ?? m[4] ?? '';
      attrs.set(attrName, decodeBasicEntities(rawVal));
    }

    if (tag === 'a') {
      const href = (attrs.get('href') || '').trim();
      if (!/^(?:https?:\/\/|mailto:|#)/i.test(href)) {
        attrs.delete('href');
        attrs.delete('target');
        attrs.delete('rel');
      } else if (/^https?:\/\//i.test(href)) {
        attrs.set('href', href);
        attrs.set('target', '_blank');
        attrs.set('rel', 'noopener noreferrer');
      } else {
        attrs.set('href', href);
      }
    } else {
      attrs.delete('href');
      attrs.delete('target');
      attrs.delete('rel');
    }

    const serializedAttrs = [...attrs.entries()]
      .map(([k, v]) => ` ${k}="${escapeHtml(v)}"`)
      .join('');

    if (VOID_ELEMENTS.has(tag)) {
      return `<${tag}>`;
    }
    return `<${tag}${serializedAttrs}${selfClose.includes('/') ? ' /' : ''}>`;
  });

  return cleaned;
}

export function stripHtmlTags(html) {
  return decodeBasicEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(?:p|div|li|blockquote|pre)>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function toAbsoluteUrl(assetUrl, siteUrl) {
  if (!assetUrl) return '';
  if (/^https?:\/\//i.test(assetUrl)) return assetUrl;
  const cleaned = String(assetUrl).replace(/^\.\//, '').replace(/^\//, '');
  return `${normalizeSiteUrl(siteUrl)}${cleaned}`;
}

export function getSortedPosts(data) {
  const posts = Array.isArray(data?.posts) ? [...data.posts] : [];
  return posts.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export function getLatestPostDateIso(data) {
  const posts = getSortedPosts(data);
  let latestMs = NaN;

  for (const post of posts) {
    const ms = Date.parse(post?.date || '');
    if (Number.isFinite(ms) && (!Number.isFinite(latestMs) || ms > latestMs)) {
      latestMs = ms;
    }
  }

  if (!Number.isFinite(latestMs)) {
    const fallbackMs = Date.parse(data?.channel?.updatedAt || '');
    latestMs = Number.isFinite(fallbackMs) ? fallbackMs : Date.now();
  }

  return new Date(latestMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatDayGroupUtc(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: date.getUTCFullYear() !== new Date().getUTCFullYear() ? 'numeric' : undefined,
    timeZone: 'UTC'
  }).format(date);
}

function formatTimeUtc(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC'
  }).format(date);
}

function extractPostHeadline(post) {
  const rawHtml = String(post?.html || '');
  const firstParagraphMatch = rawHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const candidate = stripHtmlTags(firstParagraphMatch ? firstParagraphMatch[1] : rawHtml);
  if (candidate) {
    return candidate.length > 110 ? `${candidate.slice(0, 107).trimEnd()}…` : candidate;
  }
  if (post?.media?.[0]?.caption) {
    return String(post.media[0].caption);
  }
  if (post?.linkPreview?.title) {
    return String(post.linkPreview.title);
  }
  return `Пост #${post?.id ?? ''}`.trim();
}

export function buildBlogJsonLd(data, siteUrl) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const ch = data?.channel || {};
  const posts = getSortedPosts(data);
  const latestDate = getLatestPostDateIso(data);
  const title = ch.title || 'Заметки практикующего трейдера';
  const description = ch.description || '';
  const image = ch.avatar ? toAbsoluteUrl(ch.avatar, baseUrl) : undefined;

  const blogPosts = posts.map((post) => {
    const postUrl = `${baseUrl}#post-${post.id}`;
    const articleBody = stripHtmlTags(post.html);
    const postImage = post.media?.[0]?.url ? toAbsoluteUrl(post.media[0].url, baseUrl) : undefined;
    const entry = {
      '@type': 'BlogPosting',
      headline: extractPostHeadline(post),
      datePublished: post.date,
      url: postUrl,
      mainEntityOfPage: postUrl
    };
    if (articleBody) entry.articleBody = articleBody;
    if (Array.isArray(post.tags) && post.tags.length) entry.keywords = post.tags.join(', ');
    if (postImage) entry.image = postImage;
    if (post.telegramPostUrl) entry.sameAs = post.telegramPostUrl;
    return entry;
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: title,
    alternateName: ch.handle || undefined,
    description,
    url: baseUrl,
    inLanguage: 'ru',
    image,
    sameAs: ch.telegramUrl ? [ch.telegramUrl] : undefined,
    dateModified: latestDate,
    author: {
      '@type': 'Person',
      name: title,
      url: ch.telegramUrl || baseUrl
    },
    blogPost: blogPosts
  };

  return JSON.stringify(jsonLd, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function buildSitemapXml(data, siteUrl) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const lastmod = getLatestPostDateIso(data);

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeXml(baseUrl)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
}

function renderStaticTagsHtml(posts) {
  const counts = new Map();
  posts.forEach((p) => {
    (p.tags || []).forEach((tag) => {
      const norm = String(tag).toLowerCase();
      counts.set(norm, (counts.get(norm) || 0) + 1);
    });
  });

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const buttons = [
    `<button type="button" class="tag-chip is-active" data-tag="">Все (${posts.length})</button>`
  ];

  for (const [tag, count] of sorted) {
    buttons.push(
      `<button type="button" class="tag-chip" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)} · ${count}</button>`
    );
  }

  return buttons.join('');
}

function renderStaticChartFallback(chart) {
  const title = escapeHtml(chart.title || 'График');
  const note = chart.note ? `<p class="chart-box__note">${escapeHtml(chart.note)}</p>` : '';
  const seriesSummary = Array.isArray(chart.series)
    ? chart.series.map((s) => escapeHtml(s.name || '')).filter(Boolean).join(', ')
    : '';
  return `<div class="chart-box" data-chart-fallback="true"><div class="chart-box__header"><h3 class="chart-box__title">${title}</h3></div>${seriesSummary ? `<p class="chart-box__note">${seriesSummary}</p>` : ''}${note}</div>`;
}

function renderStaticPollFallback(poll) {
  const isQuiz = poll.type === 'quiz';
  const badge = isQuiz ? 'Викторина' : poll.multiple ? 'Опрос · несколько вариантов' : 'Опрос';
  const options = Array.isArray(poll.options)
    ? poll.options
        .map((opt) => `<div class="poll-option"><span>${escapeHtml(opt.text || '')}</span></div>`)
        .join('')
    : '';
  return `<div class="poll-box" data-poll-fallback="true"><div class="poll-box__header"><span class="poll-badge${isQuiz ? ' poll-badge--quiz' : ''}">${badge}</span></div><p class="poll-question">${escapeHtml(poll.question || '')}</p><div class="poll-options">${options}</div></div>`;
}

function renderStaticCommentsHtml(post) {
  const comments = Array.isArray(post.comments) ? post.comments : [];
  const label =
    comments.length === 0
      ? 'Прокомментировать'
      : `Комментарии (${comments.length})`;

  const itemsHtml = comments
    .map(
      (c) =>
        `<div class="comment-item"><div class="comment-item__meta"><strong>${escapeHtml(c.author || 'Читатель')}</strong><span>${escapeHtml(c.date || '')}</span></div><p class="comment-item__text">${escapeHtml(c.text || '')}</p></div>`
    )
    .join('');

  return `<details class="post-comments" data-comments-post="${escapeHtml(post.id)}"><summary class="post-comments__summary"><span class="post-comments__label">${escapeHtml(label)}</span></summary><div class="post-comments__panel">${itemsHtml ? `<div class="comment-list">${itemsHtml}</div>` : ''}</div></details>`;
}

export function renderStaticFeedHtml(posts) {
  if (!posts.length) {
    return '<div class="empty-state">По выбранным фильтрам постов не найдено.</div>';
  }

  const chunks = [];
  let lastDay = null;

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const dayLabel = formatDayGroupUtc(post.date);
    if (dayLabel && dayLabel !== lastDay) {
      lastDay = dayLabel;
      chunks.push(
        `<div class="date-divider" data-day-iso="${escapeHtml(post.date)}"><span>${escapeHtml(dayLabel)}</span></div>`
      );
    }

    const cardClass = i >= 3 ? 'post-card is-deferred' : 'post-card';
    const badges = [];
    if (post.pinned) {
      badges.push('<span class="post-pin-badge">Закреплено</span>');
    }
    if (post.forwardedFrom) {
      badges.push(`<span class="post-forward">Переслано от ${escapeHtml(post.forwardedFrom)}</span>`);
    }

    const parts = [
      `<article class="${cardClass}" id="post-${escapeHtml(post.id)}" data-post-id="${escapeHtml(post.id)}">`,
      `<div class="post-card__top"><div class="post-card__badges">${badges.join('')}</div><a class="post-id-link" href="#post-${escapeHtml(post.id)}">#${escapeHtml(post.id)}</a></div>`,
      `<div class="post-body">${sanitizePostHtml(post.html || '')}</div>`
    ];

    if (post.chart) {
      parts.push(renderStaticChartFallback(post.chart));
    }

    if (post.poll) {
      parts.push(renderStaticPollFallback(post.poll));
    }

    if (Array.isArray(post.media) && post.media.length) {
      const mediaButtons = post.media
        .map((m, idx) => {
          const loadingAttr = i >= 2 ? ' loading="lazy"' : ' loading="eager"';
          return `<button type="button" class="post-media-btn" data-media-index="${idx}"><img src="${escapeHtml(m.url)}" alt="${escapeHtml(m.caption || 'Вложение к посту')}"${loadingAttr} /></button>`;
        })
        .join('');
      parts.push(`<div class="post-media-grid">${mediaButtons}</div>`);
    }

    if (post.linkPreview && /^https?:\/\//i.test(post.linkPreview.url || '')) {
      const lp = post.linkPreview;
      parts.push(
        `<a class="link-preview-card" href="${escapeHtml(lp.url)}" target="_blank" rel="noopener noreferrer">${lp.siteName ? `<span class="link-preview-card__site">${escapeHtml(lp.siteName)}</span>` : ''}${lp.title ? `<strong class="link-preview-card__title">${escapeHtml(lp.title)}</strong>` : ''}${lp.description ? `<span class="link-preview-card__desc">${escapeHtml(lp.description)}</span>` : ''}</a>`
      );
    }

    const reactionsHtml = (post.reactions || [])
      .map(
        (r) =>
          `<button type="button" class="reaction-pill" data-reaction-emoji="${escapeHtml(r.emoji)}" data-base-count="${Number(r.count) || 0}" aria-pressed="false">${escapeHtml(r.emoji)} ${Number(r.count) || 0}</button>`
      )
      .join('');

    const viewsHtml = post.views
      ? `<span>👁 ${escapeHtml(Number(post.views).toLocaleString('ru-RU'))}</span>`
      : '';

    const timeHtml = `<time datetime="${escapeHtml(post.date)}">${escapeHtml(formatTimeUtc(post.date))}</time>`;
    const copyBtnHtml = `<button type="button" class="copy-link-btn" data-copy-post="${escapeHtml(post.id)}">Ссылка</button>`;

    parts.push(
      `<footer class="post-card__footer"><div class="reactions">${reactionsHtml}</div><div class="post-meta">${viewsHtml}${timeHtml}${copyBtnHtml}</div></footer>`
    );
    parts.push(renderStaticCommentsHtml(post));
    parts.push('</article>');

    chunks.push(parts.join(''));
  }

  return chunks.join('\n');
}

function replaceMetaContent(html, attrName, attrValue, newContent) {
  const escapedAttr = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `(<meta\\s+[^>]*${attrName}=["']${escapedAttr}["'][^>]*content=)(["'])[\\s\\S]*?\\2`,
    'i'
  );
  if (re.test(html)) {
    return html.replace(re, (_, prefix, quote) => `${prefix}${quote}${escapeHtml(newContent)}${quote}`);
  }
  return html;
}

export function prerenderHtml(html, data, siteUrl) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const ch = data?.channel || {};
  const posts = getSortedPosts(data);
  const title = ch.title || 'Заметки практикующего трейдера';
  const fullTitle = `${title} — лента Telegram-канала`;
  const description =
    ch.description ||
    'Заметки практикующего трейдера: технический анализ, разбор паттернов, риск-менеджмент, графики и интерактивные тесты.';
  const ogImage = toAbsoluteUrl(ch.avatar || './media/channel-avatar.jpg', baseUrl);

  let out = html;

  // Sync <title>, canonical, description, Open Graph, Twitter Card
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(fullTitle)}</title>`);
  out = out.replace(
    /(<link\s+[^>]*rel=["']canonical["'][^>]*href=)(["'])[\s\S]*?\2/i,
    (_, prefix, quote) => `${prefix}${quote}${escapeHtml(baseUrl)}${quote}`
  );
  out = replaceMetaContent(out, 'name', 'description', description);
  out = replaceMetaContent(out, 'property', 'og:title', fullTitle);
  out = replaceMetaContent(out, 'property', 'og:description', description);
  out = replaceMetaContent(out, 'property', 'og:url', baseUrl);
  out = replaceMetaContent(out, 'property', 'og:image', ogImage);
  out = replaceMetaContent(out, 'property', 'og:site_name', title);
  out = replaceMetaContent(out, 'name', 'twitter:title', fullTitle);
  out = replaceMetaContent(out, 'name', 'twitter:description', description);
  out = replaceMetaContent(out, 'name', 'twitter:image', ogImage);

  // Sync JSON-LD Blog structured data with all posts
  const jsonLd = buildBlogJsonLd(data, baseUrl);
  out = out.replace(
    /<script\s+type=["']application\/ld\+json["']\s+id=["']blogJsonLd["'][^>]*>[\s\S]*?<\/script>/i,
    `<script type="application/ld+json" id="blogJsonLd">\n${jsonLd}\n    </script>`
  );

  // Prerender channel avatar
  const avatarInner = ch.avatar
    ? `<img src="${escapeHtml(ch.avatar)}" alt="${escapeHtml(title)}" class="channel-avatar__img" />`
    : escapeHtml(
        title
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'ТГ'
      );
  out = out.replace(
    /<div class="channel-avatar" id="channelAvatar" aria-hidden="true">[\s\S]*?<\/div>/i,
    `<div class="channel-avatar" id="channelAvatar" aria-hidden="true" data-prerendered="true">${avatarInner}</div>`
  );

  // Prerender channel title, handle, stats, telegram URL
  out = out.replace(
    /<h1 class="channel-title" id="channelTitle">[\s\S]*?<\/h1>/i,
    `<h1 class="channel-title" id="channelTitle">${escapeHtml(title)}</h1>`
  );
  out = out.replace(
    /<span id="channelHandle">[\s\S]*?<\/span>/i,
    `<span id="channelHandle">${escapeHtml(ch.handle || '')}</span>`
  );

  const chartsCount = posts.filter((p) => p.chart || (p.media && p.media.length)).length;
  const pollsCount = posts.filter((p) => p.poll).length;
  const statParts = [`${posts.length} постов`];
  if (chartsCount) statParts.push(`${chartsCount} с графиками`);
  if (pollsCount) statParts.push(`${pollsCount} тестов`);

  out = out.replace(
    /<span id="channelStats">[\s\S]*?<\/span>/i,
    `<span id="channelStats">${escapeHtml(statParts.join(' · '))}</span>`
  );

  if (ch.telegramUrl) {
    out = out.replace(
      /(<a\s+id="telegramLink"[^>]*href=)(["'])[\s\S]*?\2/i,
      (_, prefix, quote) => `${prefix}${quote}${escapeHtml(ch.telegramUrl)}${quote}`
    );
  }

  // Prerender pinned bar if channel has a pinned post
  const pinned = posts.find((p) => p.id === ch.pinnedPostId || p.pinned);
  if (pinned) {
    const pinnedText = stripHtmlTags(pinned.html).slice(0, 110);
    out = out.replace(
      /<button type="button" class="pinned-bar" id="pinnedBar"\s+hidden>/i,
      '<button type="button" class="pinned-bar" id="pinnedBar">'
    );
    out = out.replace(
      /<span class="pinned-bar__text" id="pinnedPreview">[\s\S]*?<\/span>/i,
      `<span class="pinned-bar__text" id="pinnedPreview">${escapeHtml(pinnedText)}</span>`
    );
  }

  // Prerender channel description
  out = out.replace(
    /<p id="channelDescription">[\s\S]*?<\/p>/i,
    `<p id="channelDescription">${escapeHtml(description)}</p>`
  );

  // Prerender tag strip
  const tagsHtml = renderStaticTagsHtml(posts);
  out = out.replace(
    /<nav class="tag-strip" id="tagStrip" aria-label="Фильтр по хештегам">[\s\S]*?<\/nav>/i,
    `<nav class="tag-strip" id="tagStrip" aria-label="Фильтр по хештегам" data-prerendered="true">${tagsHtml}</nav>`
  );

  // Prerender feed posts
  const feedHtml = renderStaticFeedHtml(posts);
  const updatedAttr = escapeHtml(ch.updatedAt || '');
  out = out.replace(
    /<section class="feed" id="feedContainer" aria-live="polite">[\s\S]*?<\/section>/i,
    `<section class="feed" id="feedContainer" aria-live="polite" data-prerendered="true" data-prerender-updated="${updatedAttr}">${feedHtml}</section>`
  );

  return out;
}

export function seoPrerenderPlugin(options = {}) {
  const siteUrl = normalizeSiteUrl(options.siteUrl || process.env.SITE_URL || DEFAULT_SITE_URL);
  let rootDir = process.cwd();
  let cachedData = null;

  function loadPostsData() {
    const dataPath = path.resolve(rootDir, 'public', 'data', 'posts.json');
    const raw = fs.readFileSync(dataPath, 'utf8');
    return JSON.parse(raw);
  }

  return {
    name: 'seo-prerender-and-sitemap',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
    },
    buildStart() {
      cachedData = loadPostsData();
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const data = cachedData || loadPostsData();
        return prerenderHtml(html, data, siteUrl);
      }
    },
    generateBundle() {
      const data = cachedData || loadPostsData();
      const sitemapXml = buildSitemapXml(data, siteUrl);
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: sitemapXml
      });
    }
  };
}
