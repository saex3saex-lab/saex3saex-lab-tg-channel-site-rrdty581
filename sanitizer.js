let domPurifyPromise;

function loadDOMPurify() {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

const ALLOWED_ELEMENTS = [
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
];

const ALLOWED_ATTRIBUTES = ['href', 'target', 'rel', 'class'];

/**
 * Safely sanitizes and inserts HTML into an element.
 * Uses native Element.setHTML() when available and code-splits DOMPurify as fallback.
 */
export async function safeSetHTML(el, html) {
  if ('setHTML' in Element.prototype) {
    el.setHTML(html, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES
      }
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false
    });
  }

  // Enforce safe external links and interactive hashtag buttons after sanitization
  el.querySelectorAll('a[href]').forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (!/^https?:\/\/|^mailto:|^#/i.test(href)) {
      link.removeAttribute('href');
      return;
    }
    if (/^https?:\/\//i.test(href)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Converts Telegram Desktop result.json `text` or `text_entities` into safe HTML + extracted tags.
 */
export function telegramTextToHtml(textField) {
  const tags = new Set();
  const parts = Array.isArray(textField)
    ? textField
    : typeof textField === 'string'
      ? [textField]
      : [];

  const rendered = parts
    .map((chunk) => {
      if (typeof chunk === 'string') {
        return escapeHtml(chunk).replace(/\n/g, '<br>');
      }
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
          const cleanTag = raw.replace(/^#/, '').trim().toLowerCase();
          if (cleanTag) tags.add(cleanTag);
          return `<span class="inline-tag">${escaped}</span>`;
        }
        case 'link': {
          const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
          return `<a href="${escapeHtml(url)}">${escaped}</a>`;
        }
        case 'text_link': {
          const href = String(chunk.href ?? '');
          return /^https?:\/\//i.test(href)
            ? `<a href="${escapeHtml(href)}">${escaped}</a>`
            : escaped;
        }
        default:
          return escaped;
      }
    })
    .join('');

  // Extract inline #hashtags that may appear inside plain text chunks
  const plainText = parts
    .map((c) => (typeof c === 'string' ? c : String(c?.text ?? '')))
    .join('');
  for (const match of plainText.matchAll(/#([\p{L}\p{N}_-]{2,32})/gu)) {
    tags.add(match[1].toLowerCase());
  }

  // Wrap paragraphs split by double <br>
  const paragraphs = rendered
    .split(/(?:<br>\s*){2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^<(?:blockquote|pre|ul|ol|p)/i.test(p) ? p : `<p>${p}</p>`))
    .join('');

  return {
    html: paragraphs || '<p></p>',
    tags: [...tags]
  };
}
