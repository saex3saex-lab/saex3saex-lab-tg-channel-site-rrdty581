/**
 * Renders a native <details> collapsible Telegram-style discussion thread under a post.
 * Works out of the box with local comments + optional Giscus (GitHub Discussions) embed.
 */
export function createCommentsSection(
  postId,
  initialComments = [],
  { savedComments = [], onAddComment, giscusConfig } = {}
) {
  const details = document.createElement('details');
  details.className = 'post-comments';

  let allComments = [...initialComments, ...savedComments];

  const summary = document.createElement('summary');
  summary.className = 'post-comments__summary';

  const summaryLabel = document.createElement('span');
  summaryLabel.className = 'post-comments__label';
  summary.appendChild(summaryLabel);
  details.appendChild(summary);

  const panel = document.createElement('div');
  panel.className = 'post-comments__panel';
  details.appendChild(panel);

  function updateSummaryText() {
    const n = allComments.length;
    if (n === 0) {
      summaryLabel.textContent = 'Прокомментировать';
    } else {
      const mod10 = n % 10;
      const mod100 = n % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'комментарий'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'комментария'
            : 'комментариев';
      summaryLabel.textContent = `${n} ${word}`;
    }
  }

  function formatCommentTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'только что';
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(d);
  }

  function renderPanel() {
    panel.replaceChildren();

    // If user configured Giscus (free GitHub Discussions comments), mount it lazily on open
    if (giscusConfig && giscusConfig.repo && giscusConfig.repoId) {
      const giscusSlot = document.createElement('div');
      giscusSlot.className = 'giscus-slot';
      const script = document.createElement('script');
      script.src = 'https://giscus.app/client.js';
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.repo = giscusConfig.repo;
      script.dataset.repoId = giscusConfig.repoId;
      script.dataset.category = giscusConfig.category || 'Comments';
      script.dataset.categoryId = giscusConfig.categoryId || '';
      script.dataset.mapping = 'specific';
      script.dataset.term = `post-${postId}`;
      script.dataset.reactionsEnabled = '0';
      script.dataset.emitMetadata = '0';
      script.dataset.theme = 'preferred_color_scheme';
      script.dataset.lang = 'ru';
      giscusSlot.appendChild(script);
      panel.appendChild(giscusSlot);
      return;
    }

    const list = document.createElement('div');
    list.className = 'comments-list';

    if (!allComments.length) {
      const empty = document.createElement('p');
      empty.className = 'comments-empty';
      empty.textContent = 'Пока нет комментариев — станьте первым.';
      list.appendChild(empty);
    } else {
      allComments.forEach((c) => {
        const item = document.createElement('div');
        item.className = 'comment-item';

        const meta = document.createElement('div');
        meta.className = 'comment-item__meta';

        const author = document.createElement('strong');
        author.textContent = c.author || 'Читатель';

        const time = document.createElement('span');
        time.textContent = formatCommentTime(c.date);

        meta.append(author, time);

        const body = document.createElement('p');
        body.className = 'comment-item__text';
        body.textContent = c.text;

        item.append(meta, body);
        list.appendChild(item);
      });
    }

    panel.appendChild(list);

    const form = document.createElement('form');
    form.className = 'comment-form';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.placeholder = 'Ваше имя';
    nameInput.maxLength = 40;
    nameInput.className = 'comment-form__author';
    nameInput.setAttribute('aria-label', 'Ваше имя');

    const textInput = document.createElement('input');
    textInput.type = 'text';
    textInput.required = true;
    textInput.placeholder = 'Написать комментарий…';
    textInput.maxLength = 400;
    textInput.className = 'comment-form__input';
    textInput.setAttribute('aria-label', 'Текст комментария');

    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'btn btn--primary comment-form__submit';
    sendBtn.textContent = 'Отправить';

    form.append(nameInput, textInput, sendBtn);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = textInput.value.trim();
      if (!text) return;
      const newComment = {
        author: nameInput.value.trim() || 'Гость',
        text,
        date: new Date().toISOString()
      };
      allComments.push(newComment);
      onAddComment?.(postId, newComment);
      updateSummaryText();
      renderPanel();
    });

    panel.appendChild(form);
  }

  updateSummaryText();

  let renderedOnce = false;
  details.addEventListener('toggle', () => {
    if (details.open && !renderedOnce) {
      renderedOnce = true;
      renderPanel();
    }
  });

  return details;
}
