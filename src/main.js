import { safeSetHTML, telegramTextToHtml, escapeHtml } from './components/sanitizer.js';
import { createInteractiveChart } from './components/chart.js';
import { createPollElement } from './components/poll.js';
import { createCommentsSection } from './components/comments.js';
import { enhanceLightDismissDialogs } from './components/dialog.js';

function loadJsonStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const state = {
  channel: null,
  posts: [],
  search: '',
  activeTag: null,
  chartsOnly: false,
  pollsOnly: false,
  votedReactions: loadJsonStorage('tg-site-reactions', {}),
  pollVotes: loadJsonStorage('tg-site-poll-votes', {}),
  localComments: loadJsonStorage('tg-site-comments', {})
};

const els = {
  avatar: document.getElementById('channelAvatar'),
  title: document.getElementById('channelTitle'),
  handle: document.getElementById('channelHandle'),
  stats: document.getElementById('channelStats'),
  description: document.getElementById('channelDescription'),
  telegramLink: document.getElementById('telegramLink'),
  pinnedBar: document.getElementById('pinnedBar'),
  pinnedPreview: document.getElementById('pinnedPreview'),
  searchInput: document.getElementById('searchInput'),
  chartsOnlyToggle: document.getElementById('chartsOnlyToggle'),
  pollsOnlyToggle: document.getElementById('pollsOnlyToggle'),
  tagStrip: document.getElementById('tagStrip'),
  feed: document.getElementById('feedContainer'),
  lightboxDialog: document.getElementById('lightboxDialog'),
  lightboxTitle: document.getElementById('lightboxTitle'),
  lightboxBody: document.getElementById('lightboxBody'),
  toolsDialog: document.getElementById('toolsDialog'),
  openToolsBtn: document.getElementById('openToolsBtn'),
  tgImportInput: document.getElementById('tgImportInput'),
  importStatus: document.getElementById('importStatus'),
  composeForm: document.getElementById('tab-compose'),
  downloadJsonBtn: document.getElementById('downloadJsonBtn'),
  systemThemeLabel: document.getElementById('systemThemeLabel'),
  toast: document.getElementById('toast')
};

let toastTimer;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function formatDayGroup(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
  }).format(date);
}

function formatTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function stripTags(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || '').replace(/\s+/g, ' ').trim();
}

function renderChannelHeader() {
  const ch = state.channel;
  if (!ch) return;

  if (ch.title) {
    document.title = `${ch.title} — лента Telegram-канала`;
  }

  if (ch.avatar) {
    const existingImg = els.avatar.querySelector('img.channel-avatar__img');
    if (existingImg && existingImg.getAttribute('src') === ch.avatar) {
      existingImg.alt = ch.title || 'Аватар канала';
    } else {
      const img = document.createElement('img');
      img.src = ch.avatar;
      img.alt = ch.title || 'Аватар канала';
      img.className = 'channel-avatar__img';
      els.avatar.replaceChildren(img);
    }
  } else {
    els.avatar.replaceChildren();
    const initials = (ch.title || 'ТГ')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    els.avatar.textContent = initials || 'ТГ';
  }

  els.title.textContent = ch.title;
  els.handle.textContent = ch.handle || '';
  els.description.textContent = ch.description || '';
  if (ch.telegramUrl) {
    els.telegramLink.href = ch.telegramUrl;
  }

  const chartsCount = state.posts.filter((p) => p.chart || (p.media && p.media.length)).length;
  const pollsCount = state.posts.filter((p) => p.poll).length;
  const parts = [`${state.posts.length} постов`];
  if (chartsCount) parts.push(`${chartsCount} с графиками`);
  if (pollsCount) parts.push(`${pollsCount} тестов`);
  els.stats.textContent = parts.join(' · ');

  const pinned = state.posts.find((p) => p.id === ch.pinnedPostId || p.pinned);
  if (pinned) {
    els.pinnedBar.hidden = false;
    els.pinnedPreview.textContent = stripTags(pinned.html).slice(0, 110);
    els.pinnedBar.onclick = () => {
      const target = document.getElementById(`post-${pinned.id}`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.classList.add('is-highlighted');
        setTimeout(() => target.classList.remove('is-highlighted'), 1600);
      }
    };
  } else {
    els.pinnedBar.hidden = true;
  }
}

function renderTags() {
  const counts = new Map();
  state.posts.forEach((p) => {
    (p.tags || []).forEach((tag) => {
      const norm = String(tag).toLowerCase();
      counts.set(norm, (counts.get(norm) || 0) + 1);
    });
  });

  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  els.tagStrip.replaceChildren();

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `tag-chip${state.activeTag === null ? ' is-active' : ''}`;
  allBtn.textContent = `Все (${state.posts.length})`;
  allBtn.addEventListener('click', () => {
    state.activeTag = null;
    renderTags();
    renderFeed();
  });
  els.tagStrip.appendChild(allBtn);

  sorted.forEach(([tag, count]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tag-chip${state.activeTag === tag ? ' is-active' : ''}`;
    btn.textContent = `#${tag} · ${count}`;
    btn.addEventListener('click', () => {
      state.activeTag = state.activeTag === tag ? null : tag;
      renderTags();
      renderFeed();
    });
    els.tagStrip.appendChild(btn);
  });
}

function openChartLightbox(chartData) {
  els.lightboxTitle.textContent = chartData.title || 'График';
  els.lightboxBody.replaceChildren(createInteractiveChart(chartData, { expanded: true }));
  els.lightboxDialog.showModal();
}

function openMediaLightbox(item) {
  els.lightboxTitle.textContent = item.caption || 'Изображение';
  const img = document.createElement('img');
  img.src = item.url;
  img.alt = item.caption || 'Изображение из поста';
  img.style.maxWidth = '100%';
  img.style.height = 'auto';
  img.style.borderRadius = '10px';
  els.lightboxBody.replaceChildren(img);
  els.lightboxDialog.showModal();
}

function getFilteredPosts() {
  const q = state.search.trim().toLowerCase();
  return state.posts
    .filter((p) => {
      if (state.chartsOnly && !p.chart && !(p.media && p.media.length)) return false;
      if (state.pollsOnly && !p.poll) return false;
      if (state.activeTag && !(p.tags || []).map((t) => t.toLowerCase()).includes(state.activeTag)) {
        return false;
      }
      if (q) {
        const haystack = [
          stripTags(p.html),
          (p.tags || []).join(' '),
          p.chart?.title || '',
          p.chart?.note || '',
          p.poll?.question || ''
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }
      return true;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

let feedRenderToken = 0;

function bindInlineTags(bodyEl) {
  bodyEl.querySelectorAll('.inline-tag').forEach((span) => {
    const clean = span.textContent.replace(/^#/, '').trim().toLowerCase();
    span.addEventListener('click', () => {
      state.activeTag = state.activeTag === clean ? null : clean;
      renderTags();
      renderFeed();
    });
  });
}

function bindReactionButton(btn, postId, emoji, baseCount) {
  const key = `${postId}:${emoji}`;
  const isVoted = Boolean(state.votedReactions[key]);
  btn.classList.toggle('is-voted', isVoted);
  btn.setAttribute('aria-pressed', String(isVoted));
  btn.textContent = `${emoji} ${baseCount + (isVoted ? 1 : 0)}`;

  btn.addEventListener('click', () => {
    state.votedReactions[key] = !state.votedReactions[key];
    saveJsonStorage('tg-site-reactions', state.votedReactions);
    const nowVoted = state.votedReactions[key];
    btn.classList.toggle('is-voted', nowVoted);
    btn.setAttribute('aria-pressed', String(nowVoted));
    btn.textContent = `${emoji} ${baseCount + (nowVoted ? 1 : 0)}`;
  });
}

function bindCopyLinkButton(copyBtn, postId) {
  copyBtn.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#post-${postId}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Ссылка на пост #${postId} скопирована`);
    } catch {
      location.hash = `post-${postId}`;
      showToast(`Открыт пост #${postId}`);
    }
  });
}

function createCommentsForPost(post) {
  return createCommentsSection(post.id, post.comments || [], {
    savedComments: state.localComments[post.id] || [],
    giscusConfig: state.channel?.giscus,
    onAddComment: (id, comment) => {
      state.localComments[id] = [...(state.localComments[id] || []), comment];
      saveJsonStorage('tg-site-comments', state.localComments);
      showToast('Комментарий добавлен');
    }
  });
}

function hydratePrerenderedTags() {
  if (els.tagStrip.dataset.prerendered !== 'true' || els.tagStrip.dataset.hydrated === 'true') {
    return false;
  }
  const chips = els.tagStrip.querySelectorAll('.tag-chip[data-tag]');
  if (!chips.length) return false;

  els.tagStrip.dataset.hydrated = 'true';
  chips.forEach((btn) => {
    const rawTag = btn.dataset.tag || '';
    btn.addEventListener('click', () => {
      state.activeTag = rawTag ? (state.activeTag === rawTag ? null : rawTag) : null;
      renderTags();
      renderFeed();
    });
  });
  return true;
}

function hydratePrerenderedFeed() {
  if (els.feed.dataset.prerendered !== 'true' || els.feed.dataset.hydrated === 'true') {
    return false;
  }

  const expectedUpdated = els.feed.dataset.prerenderUpdated || '';
  const currentUpdated = String(state.channel?.updatedAt || '');
  if (expectedUpdated !== currentUpdated) {
    return false;
  }

  const posts = getFilteredPosts();
  const existingArticles = [...els.feed.querySelectorAll('article.post-card[data-post-id]')];
  if (existingArticles.length !== posts.length) {
    return false;
  }

  for (let i = 0; i < posts.length; i++) {
    if (String(posts[i].id) !== existingArticles[i].dataset.postId) {
      return false;
    }
  }

  els.feed.dataset.hydrated = 'true';

  // Refresh date divider labels to the visitor's local timezone
  els.feed.querySelectorAll('.date-divider[data-day-iso]').forEach((divider) => {
    const label = formatDayGroup(divider.dataset.dayIso);
    const pill = divider.querySelector('span');
    if (label && pill) pill.textContent = label;
  });

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const article = existingArticles[i];

    const body = article.querySelector('.post-body');
    if (body) {
      bindInlineTags(body);
    }

    if (post.chart) {
      const chartEl = createInteractiveChart(post.chart, { onExpand: openChartLightbox });
      const chartFallback = article.querySelector('[data-chart-fallback]');
      if (chartFallback) {
        chartFallback.replaceWith(chartEl);
      } else if (body) {
        body.after(chartEl);
      }
    }

    if (post.poll) {
      const pollEl = createPollElement(post.poll, post.id, {
        savedVote: state.pollVotes[post.id],
        onVote: (id, selection) => {
          if (selection === null) delete state.pollVotes[id];
          else state.pollVotes[id] = selection;
          saveJsonStorage('tg-site-poll-votes', state.pollVotes);
        }
      });
      const pollFallback = article.querySelector('[data-poll-fallback]');
      if (pollFallback) {
        pollFallback.replaceWith(pollEl);
      } else if (body) {
        body.after(pollEl);
      }
    }

    if (Array.isArray(post.media) && post.media.length) {
      article.querySelectorAll('.post-media-btn[data-media-index]').forEach((btn) => {
        const idx = Number(btn.dataset.mediaIndex);
        const item = post.media[idx];
        if (item) {
          btn.addEventListener('click', () => openMediaLightbox(item));
        }
      });
    }

    const reactionsByEmoji = new Map((post.reactions || []).map((r) => [r.emoji, Number(r.count) || 0]));
    article.querySelectorAll('.reaction-pill[data-reaction-emoji]').forEach((btn) => {
      const emoji = btn.dataset.reactionEmoji;
      const baseCount = reactionsByEmoji.get(emoji) ?? (Number(btn.dataset.baseCount) || 0);
      bindReactionButton(btn, post.id, emoji, baseCount);
    });

    const timeEl = article.querySelector('.post-meta time[datetime]');
    if (timeEl) {
      const localTime = formatTime(post.date);
      if (localTime) timeEl.textContent = localTime;
    }

    const copyBtn = article.querySelector('.copy-link-btn');
    if (copyBtn) {
      bindCopyLinkButton(copyBtn, post.id);
    }

    const staticComments = article.querySelector('details.post-comments');
    const interactiveComments = createCommentsForPost(post);
    if (staticComments) {
      if (staticComments.open) interactiveComments.open = true;
      staticComments.replaceWith(interactiveComments);
    } else {
      article.appendChild(interactiveComments);
    }
  }

  return true;
}

async function renderFeed() {
  const token = ++feedRenderToken;
  const posts = getFilteredPosts();

  if (!posts.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'По выбранным фильтрам постов не найдено.';
    els.feed.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  let lastDay = null;

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const dayLabel = formatDayGroup(post.date);
    if (dayLabel && dayLabel !== lastDay) {
      lastDay = dayLabel;
      const divider = document.createElement('div');
      divider.className = 'date-divider';
      const pill = document.createElement('span');
      pill.textContent = dayLabel;
      divider.appendChild(pill);
      fragment.appendChild(divider);
    }

    const article = document.createElement('article');
    article.className = i >= 3 ? 'post-card is-deferred' : 'post-card';
    article.id = `post-${post.id}`;
    article.dataset.postId = String(post.id);

    // Top metadata row
    const top = document.createElement('div');
    top.className = 'post-card__top';

    const badges = document.createElement('div');
    badges.className = 'post-card__badges';

    if (post.pinned) {
      const pin = document.createElement('span');
      pin.className = 'post-pin-badge';
      pin.textContent = 'Закреплено';
      badges.appendChild(pin);
    }

    if (post.forwardedFrom) {
      const fwd = document.createElement('span');
      fwd.className = 'post-forward';
      fwd.textContent = `Переслано от ${post.forwardedFrom}`;
      badges.appendChild(fwd);
    }

    const idLink = document.createElement('a');
    idLink.className = 'post-id-link';
    idLink.href = `#post-${post.id}`;
    idLink.textContent = `#${post.id}`;

    top.append(badges, idLink);
    article.appendChild(top);

    // Rich text body
    const body = document.createElement('div');
    body.className = 'post-body';
    await safeSetHTML(body, post.html || '');
    if (token !== feedRenderToken) return;

    bindInlineTags(body);
    article.appendChild(body);

    // Optional interactive chart
    if (post.chart) {
      article.appendChild(
        createInteractiveChart(post.chart, {
          onExpand: openChartLightbox
        })
      );
    }

    // Optional interactive Telegram-style quiz / poll
    if (post.poll) {
      article.appendChild(
        createPollElement(post.poll, post.id, {
          savedVote: state.pollVotes[post.id],
          onVote: (id, selection) => {
            if (selection === null) delete state.pollVotes[id];
            else state.pollVotes[id] = selection;
            saveJsonStorage('tg-site-poll-votes', state.pollVotes);
          }
        })
      );
    }

    // Optional attached screenshots/images
    if (Array.isArray(post.media) && post.media.length) {
      const grid = document.createElement('div');
      grid.className = 'post-media-grid';
      post.media.forEach((m) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'post-media-btn';
        const img = document.createElement('img');
        img.src = m.url;
        img.alt = m.caption || 'Вложение к посту';
        img.loading = i >= 2 ? 'lazy' : 'eager';
        btn.appendChild(img);
        btn.addEventListener('click', () => openMediaLightbox(m));
        grid.appendChild(btn);
      });
      article.appendChild(grid);
    }

    // Optional Telegram-style link preview card
    if (post.linkPreview && /^https?:\/\//i.test(post.linkPreview.url || '')) {
      const preview = document.createElement('a');
      preview.className = 'link-preview-card';
      preview.href = post.linkPreview.url;
      preview.target = '_blank';
      preview.rel = 'noopener noreferrer';

      if (post.linkPreview.siteName) {
        const site = document.createElement('span');
        site.className = 'link-preview-card__site';
        site.textContent = post.linkPreview.siteName;
        preview.appendChild(site);
      }
      if (post.linkPreview.title) {
        const title = document.createElement('strong');
        title.className = 'link-preview-card__title';
        title.textContent = post.linkPreview.title;
        preview.appendChild(title);
      }
      if (post.linkPreview.description) {
        const desc = document.createElement('span');
        desc.className = 'link-preview-card__desc';
        desc.textContent = post.linkPreview.description;
        preview.appendChild(desc);
      }
      article.appendChild(preview);
    }

    // Footer: reactions, views, time, copy link
    const footer = document.createElement('footer');
    footer.className = 'post-card__footer';

    const reactionsEl = document.createElement('div');
    reactionsEl.className = 'reactions';
    (post.reactions || []).forEach((r) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reaction-pill';
      bindReactionButton(btn, post.id, r.emoji, Number(r.count) || 0);
      reactionsEl.appendChild(btn);
    });

    const meta = document.createElement('div');
    meta.className = 'post-meta';

    if (post.views) {
      const views = document.createElement('span');
      views.textContent = `👁 ${post.views.toLocaleString('ru-RU')}`;
      meta.appendChild(views);
    }

    const time = document.createElement('time');
    time.dateTime = post.date;
    time.textContent = formatTime(post.date);
    meta.appendChild(time);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-link-btn';
    copyBtn.textContent = 'Ссылка';
    bindCopyLinkButton(copyBtn, post.id);
    meta.appendChild(copyBtn);

    footer.append(reactionsEl, meta);
    article.appendChild(footer);

    // Collapsible Telegram-style comments thread
    article.appendChild(createCommentsForPost(post));

    fragment.appendChild(article);
  }

  if (token !== feedRenderToken) return;
  els.feed.replaceChildren(fragment);
}

function setupThemeSettings() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function updateSystemLabel() {
    els.systemThemeLabel.textContent = `Системная (${mediaQuery.matches ? 'тёмная' : 'светлая'})`;
  }

  function syncRadios() {
    let stored = null;
    try {
      stored = localStorage.getItem('color-scheme');
    } catch {}
    const current = stored === 'light' || stored === 'dark' ? stored : 'system';
    const input = document.querySelector(`input[name="themeScheme"][value="${current}"]`);
    if (input) input.checked = true;
  }

  function applyTheme(value) {
    if (value === 'light' || value === 'dark') {
      meta.content = value;
      try {
        localStorage.setItem('color-scheme', value);
      } catch {}
    } else {
      meta.content = 'light dark';
      try {
        localStorage.removeItem('color-scheme');
      } catch {}
    }
  }

  document.querySelectorAll('input[name="themeScheme"]').forEach((radio) => {
    radio.addEventListener('change', (e) => applyTheme(e.target.value));
  });

  mediaQuery.addEventListener('change', updateSystemLabel);
  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') {
      applyTheme(e.newValue || 'system');
      syncRadios();
    }
  });

  updateSystemLabel();
  syncRadios();
}

function setupToolsModal() {
  els.openToolsBtn.addEventListener('click', () => els.toolsDialog.showModal());

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.hidden = panel.id !== `tab-${tab}`;
      });
    });
  });

  // Client-side Telegram Desktop result.json importer (texts + polls)
  els.tgImportInput.addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const messages = Array.isArray(raw.messages) ? raw.messages : [];
      const imported = messages
        .filter((m) => m.type === 'message' && (m.text || m.text_entities || m.poll))
        .map((m) => {
          const { html, tags } = telegramTextToHtml(m.text_entities || m.text);
          let poll;
          if (m.poll && Array.isArray(m.poll.answers)) {
            poll = {
              type: 'poll',
              question: m.poll.question || 'Опрос',
              options: m.poll.answers.map((a) => ({
                text: String(a.text ?? ''),
                votes: Number(a.voters) || 0
              }))
            };
            if (!tags.includes('опрос')) tags.push('опрос');
          }
          return {
            id: Number(m.id) || Date.now(),
            date: m.date ? new Date(m.date).toISOString() : new Date().toISOString(),
            forwardedFrom: m.forwarded_from || undefined,
            tags,
            html,
            poll,
            comments: [],
            reactions: (m.reactions || []).map((r) => ({
              emoji: r.emoji || '👍',
              count: Number(r.count) || 1
            }))
          };
        })
        .filter((p) => stripTags(p.html).length > 0 || p.poll);

      if (!imported.length) {
        els.importStatus.textContent = 'Не удалось найти посты или опросы в этом JSON-файле.';
        return;
      }

      if (raw.name) {
        state.channel = {
          ...state.channel,
          title: raw.name,
          handle: raw.id ? `ID: ${raw.id}` : state.channel.handle
        };
      }
      state.posts = imported;
      renderChannelHeader();
      renderTags();
      await renderFeed();
      els.importStatus.textContent = `Импортировано постов: ${imported.length}. Скачайте готовый posts.json во вкладке «Оформление и экспорт».`;
      showToast(`Загружено ${imported.length} постов из Telegram`);
    } catch (err) {
      els.importStatus.textContent = `Ошибка чтения JSON: ${err.message}`;
    }
  });

  // Quick post + interactive chart + interactive quiz/poll composer
  els.composeForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const text = document.getElementById('postTextInput').value.trim();
    if (!text) return;

    const tags = [...new Set([...text.matchAll(/#([\p{L}\p{N}_-]{2,32})/gu)].map((m) => m[1].toLowerCase()))];
    const html = text
      .split(/\n{2,}/)
      .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
      .join('');

    const chartTitle = document.getElementById('chartTitleInput').value.trim();
    const chartType = document.getElementById('chartTypeInput').value;
    const labelsRaw = document.getElementById('chartLabelsInput').value.trim();
    const valuesRaw = document.getElementById('chartValuesInput').value.trim();

    let chart;
    if (labelsRaw && valuesRaw) {
      const labels = labelsRaw.split(',').map((s) => s.trim()).filter(Boolean);
      const values = valuesRaw.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
      if (labels.length && values.length) {
        chart = {
          title: chartTitle || 'Новый график',
          type: chartType,
          labels: labels.slice(0, values.length),
          series: [{ name: chartTitle || 'Значение', color: '#1d74d8', values: values.slice(0, labels.length) }]
        };
      }
    }

    const pollQuestion = document.getElementById('pollQuestionInput').value.trim();
    const pollMode = document.getElementById('pollTypeInput').value;
    const pollOptionsRaw = document
      .getElementById('pollOptionsInput')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    let poll;
    if (pollQuestion && pollOptionsRaw.length >= 2) {
      const correctIdx = Math.max(
        0,
        Math.min(pollOptionsRaw.length - 1, (parseInt(document.getElementById('pollCorrectInput').value, 10) || 1) - 1)
      );
      const explanation = document.getElementById('pollExplanationInput').value.trim();
      poll = {
        type: pollMode === 'quiz' ? 'quiz' : 'poll',
        multiple: pollMode === 'poll-multi',
        question: pollQuestion,
        correctIndex: pollMode === 'quiz' ? correctIdx : undefined,
        explanation: pollMode === 'quiz' && explanation ? explanation : undefined,
        options: pollOptionsRaw.map((optText) => ({ text: optText, votes: 0 }))
      };
      if (!tags.includes(pollMode === 'quiz' ? 'тест' : 'опрос')) {
        tags.push(pollMode === 'quiz' ? 'тест' : 'опрос');
      }
    }

    const nextId = Math.max(0, ...state.posts.map((p) => Number(p.id) || 0)) + 1;
    state.posts.unshift({
      id: nextId,
      date: new Date().toISOString(),
      views: 1,
      tags,
      html,
      chart,
      poll,
      comments: [],
      reactions: [{ emoji: '🔥', count: 1 }]
    });

    els.composeForm.reset();
    els.toolsDialog.close();
    renderChannelHeader();
    renderTags();
    await renderFeed();
    showToast(`Пост #${nextId} добавлен в ленту`);
  });

  // Download current state as posts.json
  els.downloadJsonBtn.addEventListener('click', () => {
    const payload = JSON.stringify({ channel: state.channel, posts: state.posts }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'posts.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Файл posts.json скачан');
  });
}

async function init() {
  enhanceLightDismissDialogs();
  setupThemeSettings();
  setupToolsModal();

  els.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderFeed();
  });

  els.chartsOnlyToggle.addEventListener('change', (e) => {
    state.chartsOnly = e.target.checked;
    renderFeed();
  });

  els.pollsOnlyToggle.addEventListener('change', (e) => {
    state.pollsOnly = e.target.checked;
    renderFeed();
  });

  try {
    const res = await fetch('./data/posts.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.channel = data.channel;
    state.posts = Array.isArray(data.posts) ? data.posts : [];
    renderChannelHeader();
    const hydratedFeed = hydratePrerenderedFeed();
    if (!hydratedFeed || !hydratePrerenderedTags()) {
      renderTags();
    }
    if (!hydratedFeed) {
      await renderFeed();
    }
  } catch (err) {
    if (els.feed.dataset.prerendered === 'true') {
      showToast('Показана статическая версия ленты');
    } else {
      els.feed.innerHTML = `<div class="empty-state">Не удалось загрузить ленту: ${escapeHtml(err.message)}</div>`;
    }
  }
}

init();
