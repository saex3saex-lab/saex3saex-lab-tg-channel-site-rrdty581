#!/usr/bin/env node
/**
 * Импортирует архив из Telegram Desktop (result.json + папка photos/)
 * в public/data/posts.json и public/media/.
 *
 * Запуск:
 *   npm run import:tg -- /путь/к/экспорту/result.json
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'public', 'data', 'posts.json');
const MEDIA_DIR = path.join(ROOT, 'public', 'media');

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Укажите путь к result.json: npm run import:tg -- ./export/result.json');
  process.exit(1);
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function convertEntities(textField) {
  const tags = new Set();
  const parts = Array.isArray(textField) ? textField : typeof textField === 'string' ? [textField] : [];

  const rendered = parts
    .map((chunk) => {
      if (typeof chunk === 'string') return escapeHtml(chunk).replace(/\n/g, '<br>');
      if (!chunk || typeof chunk !== 'object') return '';
      const raw = String(chunk.text ?? '');
      const escaped = escapeHtml(raw).replace(/\n/g, '<br>');

      switch (chunk.type) {
        case 'bold':
          return `<strong>${escaped}</strong>`;
        case 'italic':
          return `<em>${escaped}</em>`;
        case 'underline':
          return `<u>${escaped}</u>`;
        case 'strikethrough':
          return `<s>${escaped}</s>`;
        case 'code':
          return `<code>${escaped}</code>`;
        case 'pre':
          return `<pre><code>${escapeHtml(raw)}</code></pre>`;
        case 'blockquote':
          return `<blockquote>${escaped}</blockquote>`;
        case 'hashtag': {
          const t = raw.replace(/^#/, '').trim().toLowerCase();
          if (t) tags.add(t);
          return `<span class="inline-tag">${escaped}</span>`;
        }
        case 'link': {
          const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
          return `<a href="${escapeHtml(url)}">${escaped}</a>`;
        }
        case 'text_link':
          return /^https?:\/\//i.test(String(chunk.href ?? ''))
            ? `<a href="${escapeHtml(chunk.href)}">${escaped}</a>`
            : escaped;
        default:
          return escaped;
      }
    })
    .join('');

  const plain = parts.map((c) => (typeof c === 'string' ? c : String(c?.text ?? ''))).join('');
  for (const m of plain.matchAll(/#([\p{L}\p{N}_-]{2,32})/gu)) {
    tags.add(m[1].toLowerCase());
  }

  const html = rendered
    .split(/(?:<br>\s*){2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^<(?:blockquote|pre|ul|ol|p)/i.test(p) ? p : `<p>${p}</p>`))
    .join('');

  return { html, tags: [...tags] };
}

async function main() {
  const absInput = path.resolve(inputPath);
  const exportDir = path.dirname(absInput);
  const raw = JSON.parse(await fs.readFile(absInput, 'utf8'));

  let existing = { channel: {}, posts: [] };
  try {
    existing = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
  } catch {}
  const byId = new Map((existing.posts || []).map((p) => [Number(p.id), p]));

  await fs.mkdir(MEDIA_DIR, { recursive: true });
  let count = 0;

  for (const msg of raw.messages || []) {
    if (msg.type !== 'message') continue;
    const id = Number(msg.id);
    const { html, tags } = convertEntities(msg.text_entities || msg.text);

    const media = [];
    if (msg.photo && typeof msg.photo === 'string') {
      const srcPhoto = path.join(exportDir, msg.photo);
      const destName = `tg-${id}-${path.basename(msg.photo)}`;
      try {
        await fs.copyFile(srcPhoto, path.join(MEDIA_DIR, destName));
        media.push({ url: `./media/${destName}`, caption: `Изображение к посту #${id}` });
      } catch {}
    }

    let poll;
    if (msg.poll && Array.isArray(msg.poll.answers)) {
      poll = {
        type: 'poll',
        question: msg.poll.question || 'Опрос',
        options: msg.poll.answers.map((a) => ({
          text: String(a.text ?? ''),
          votes: Number(a.voters) || 0
        }))
      };
      if (!tags.includes('опрос')) tags.push('опрос');
    }

    if (!html && !media.length && !poll) continue;

    const prev = byId.get(id) || {};
    byId.set(id, {
      ...prev,
      id,
      date: msg.date ? new Date(msg.date).toISOString() : new Date().toISOString(),
      forwardedFrom: msg.forwarded_from || prev.forwardedFrom,
      tags,
      html,
      media: media.length ? media : prev.media,
      chart: prev.chart,
      poll: poll || prev.poll,
      comments: prev.comments || [],
      reactions: Array.isArray(msg.reactions)
        ? msg.reactions.map((r) => ({ emoji: r.emoji || '👍', count: Number(r.count) || 1 }))
        : prev.reactions || []
    });
    count++;
  }

  const posts = [...byId.values()].sort((a, b) => new Date(b.date) - new Date(a.date));
  const payload = {
    channel: {
      ...existing.channel,
      title: raw.name || existing.channel?.title || 'Мой канал',
      updatedAt: new Date().toISOString()
    },
    posts
  };

  await fs.writeFile(DATA_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`Импортировано ${count} постов из ${absInput}. Всего в ленте: ${posts.length}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
