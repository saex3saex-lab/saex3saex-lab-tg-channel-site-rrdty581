/**
 * Renders a Telegram-style interactive Quiz (with right/wrong answer + explanation)
 * or Poll (single or multiple choice with live percentage bars).
 */
export function createPollElement(pollData, postId, { savedVote, onVote } = {}) {
  const isQuiz = pollData.type === 'quiz';
  const isMultiple = !isQuiz && Boolean(pollData.multiple);
  const options = Array.isArray(pollData.options) ? pollData.options : [];

  const container = document.createElement('div');
  container.className = 'poll-box';

  let currentSelection = Array.isArray(savedVote)
    ? [...savedVote]
    : typeof savedVote === 'number'
      ? [savedVote]
      : null;

  const pendingMulti = new Set();

  function render() {
    container.replaceChildren();

    const header = document.createElement('div');
    header.className = 'poll-box__header';

    const badge = document.createElement('span');
    badge.className = `poll-badge${isQuiz ? ' poll-badge--quiz' : ''}`;
    badge.textContent = isQuiz
      ? 'Викторина'
      : isMultiple
        ? 'Опрос · несколько вариантов'
        : 'Опрос';

    const question = document.createElement('p');
    question.className = 'poll-box__question';
    question.textContent = pollData.question || 'Вопрос';

    header.append(badge, question);
    container.appendChild(header);

    const hasVoted = currentSelection !== null;
    const baseTotal = options.reduce((sum, o) => sum + (Number(o.votes) || 0), 0);
    const totalVotes = baseTotal + (hasVoted ? 1 : 0);

    const list = document.createElement('div');
    list.className = 'poll-options';

    options.forEach((opt, idx) => {
      const votedThis = hasVoted && currentSelection.includes(idx);
      const isCorrect = isQuiz && idx === pollData.correctIndex;
      const isWrongChoice = isQuiz && votedThis && !isCorrect;

      const optVotes = (Number(opt.votes) || 0) + (votedThis ? 1 : 0);
      const pct = totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'poll-option';
      if (hasVoted) btn.classList.add('is-revealed');
      if (votedThis) btn.classList.add('is-selected');
      if (hasVoted && isCorrect) btn.classList.add('is-correct');
      if (hasVoted && isWrongChoice) btn.classList.add('is-wrong');
      if (isMultiple && !hasVoted && pendingMulti.has(idx)) btn.classList.add('is-pending');
      btn.disabled = hasVoted && isQuiz;

      // Progress bar backdrop (visible once voted)
      const fill = document.createElement('span');
      fill.className = 'poll-option__fill';
      fill.style.width = hasVoted ? `${pct}%` : '0%';
      btn.appendChild(fill);

      const content = document.createElement('span');
      content.className = 'poll-option__content';

      const marker = document.createElement('span');
      marker.className = 'poll-option__marker';
      if (hasVoted) {
        if (isQuiz && isCorrect) marker.textContent = '✓';
        else if (isWrongChoice) marker.textContent = '✕';
        else if (votedThis) marker.textContent = '●';
        else marker.textContent = '○';
      } else if (isMultiple) {
        marker.textContent = pendingMulti.has(idx) ? '☑' : '☐';
      } else {
        marker.textContent = '○';
      }

      const text = document.createElement('span');
      text.className = 'poll-option__text';
      text.textContent = opt.text;

      content.append(marker, text);

      if (hasVoted) {
        const pctEl = document.createElement('span');
        pctEl.className = 'poll-option__pct';
        pctEl.textContent = `${pct}%`;
        content.appendChild(pctEl);
      }

      btn.appendChild(content);

      btn.addEventListener('click', () => {
        if (hasVoted) return;
        if (isMultiple) {
          if (pendingMulti.has(idx)) pendingMulti.delete(idx);
          else pendingMulti.add(idx);
          render();
        } else {
          currentSelection = [idx];
          onVote?.(postId, currentSelection);
          render();
        }
      });

      list.appendChild(btn);
    });

    container.appendChild(list);

    if (isMultiple && !hasVoted) {
      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = 'btn btn--primary poll-submit-btn';
      submitBtn.disabled = pendingMulti.size === 0;
      submitBtn.textContent = 'Проголосовать';
      submitBtn.addEventListener('click', () => {
        if (!pendingMulti.size) return;
        currentSelection = [...pendingMulti];
        onVote?.(postId, currentSelection);
        render();
      });
      container.appendChild(submitBtn);
    }

    if (hasVoted && isQuiz && pollData.explanation) {
      const exp = document.createElement('div');
      exp.className = 'poll-explanation';
      const right = currentSelection.includes(pollData.correctIndex);
      exp.textContent = `${right ? 'Верно! ' : 'Пояснение: '}${pollData.explanation}`;
      container.appendChild(exp);
    }

    const footer = document.createElement('div');
    footer.className = 'poll-box__footer';

    const countSpan = document.createElement('span');
    countSpan.textContent = `${totalVotes.toLocaleString('ru-RU')} голосов`;
    footer.appendChild(countSpan);

    if (hasVoted && !isQuiz) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'poll-reset-btn';
      resetBtn.textContent = 'Переголосовать';
      resetBtn.addEventListener('click', () => {
        currentSelection = null;
        pendingMulti.clear();
        onVote?.(postId, null);
        render();
      });
      footer.appendChild(resetBtn);
    }

    container.appendChild(footer);
  }

  render();
  return container;
}
