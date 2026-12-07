const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function formatNumber(val, unit = '') {
  const formatted = Number.isInteger(val)
    ? String(val)
    : Number(val).toFixed(1).replace(/\.0$/, '');
  return `${formatted}${unit}`;
}

/**
 * Renders a crisp, zero-dependency interactive SVG chart (line, area, bar)
 * with hover tooltips, series toggles, and optional fullscreen expand action.
 */
export function createInteractiveChart(chartData, { expanded = false, onExpand } = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = expanded ? 'chart-box chart-box--expanded' : 'chart-box';

  const hiddenSeries = new Set();

  // Header
  const header = document.createElement('div');
  header.className = 'chart-box__header';

  const titleEl = document.createElement('h3');
  titleEl.className = 'chart-box__title';
  titleEl.textContent = chartData.title || 'График';
  header.appendChild(titleEl);

  const controls = document.createElement('div');
  controls.className = 'chart-box__controls';

  if (onExpand && !expanded) {
    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'icon-btn icon-btn--subtle';
    expandBtn.setAttribute('aria-label', 'Открыть график на весь экран');
    expandBtn.title = 'Увеличить график';
    expandBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
    expandBtn.addEventListener('click', () => onExpand(chartData));
    controls.appendChild(expandBtn);
  }
  header.appendChild(controls);
  wrapper.appendChild(header);

  // Interactive Legend
  const legend = document.createElement('div');
  legend.className = 'chart-box__legend';
  wrapper.appendChild(legend);

  // Stage container
  const stage = document.createElement('div');
  stage.className = 'chart-box__stage';
  wrapper.appendChild(stage);

  // Tooltip
  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  tooltip.hidden = true;
  stage.appendChild(tooltip);

  // Footer note
  if (chartData.note) {
    const note = document.createElement('p');
    note.className = 'chart-box__note';
    note.textContent = chartData.note;
    wrapper.appendChild(note);
  }

  const seriesList = Array.isArray(chartData.series) ? chartData.series : [];
  const labels = Array.isArray(chartData.labels) ? chartData.labels : [];
  const unit = chartData.unit || '';
  const type = chartData.type || 'line';

  function renderLegend() {
    legend.replaceChildren();
    if (seriesList.length <= 1 && type !== 'line') return;

    seriesList.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isHidden = hiddenSeries.has(idx);
      btn.className = `chart-legend-item${isHidden ? ' is-muted' : ''}`;
      btn.setAttribute('aria-pressed', String(!isHidden));

      const dot = document.createElement('span');
      dot.className = 'chart-legend-dot';
      dot.style.backgroundColor = s.color || '#2563eb';
      btn.appendChild(dot);

      const label = document.createElement('span');
      label.textContent = s.name;
      btn.appendChild(label);

      btn.addEventListener('click', () => {
        if (hiddenSeries.has(idx)) {
          hiddenSeries.delete(idx);
        } else if (hiddenSeries.size < seriesList.length - 1) {
          hiddenSeries.add(idx);
        }
        renderLegend();
        renderSvg();
      });

      legend.appendChild(btn);
    });
  }

  function renderSvg() {
    const existing = stage.querySelector('svg');
    if (existing) existing.remove();

    const width = expanded ? 820 : 620;
    const height = expanded ? 360 : 240;
    const pad = { top: 18, right: 18, bottom: 32, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const visibleSeries = seriesList
      .map((s, idx) => ({ ...s, idx }))
      .filter((s) => !hiddenSeries.has(s.idx));

    const allVals = visibleSeries.flatMap((s) => s.values || []);
    let minVal = Math.min(...allVals, type === 'bar' ? 0 : Infinity);
    let maxVal = Math.max(...allVals, type === 'bar' ? 0 : -Infinity);

    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      minVal = 0;
      maxVal = 10;
    }
    if (minVal === maxVal) {
      minVal -= 1;
      maxVal += 1;
    }

    const range = maxVal - minVal;
    const yMin = type === 'bar' ? Math.min(0, minVal - range * 0.1) : minVal - range * 0.12;
    const yMax = maxVal + range * 0.12;
    const ySpan = yMax - yMin || 1;

    const yScale = (v) => pad.top + plotH - ((v - yMin) / ySpan) * plotH;
    const xCount = Math.max(labels.length, 1);
    const xStep = type === 'bar' ? plotW / xCount : xCount > 1 ? plotW / (xCount - 1) : plotW / 2;
    const xPos = (i) =>
      type === 'bar'
        ? pad.left + xStep * i + xStep / 2
        : xCount > 1
          ? pad.left + xStep * i
          : pad.left + plotW / 2;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} ${height}`,
      class: 'chart-svg',
      role: 'img',
      'aria-label': chartData.title || 'Интерактивный график'
    });

    // Horizontal gridlines + Y labels
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const val = yMin + (ySpan * t) / ticks;
      const y = yScale(val);
      svg.appendChild(
        svgEl('line', {
          x1: pad.left,
          x2: width - pad.right,
          y1: y,
          y2: y,
          class: 'chart-grid-line'
        })
      );
      const label = svgEl('text', {
        x: pad.left - 8,
        y: y + 4,
        'text-anchor': 'end',
        class: 'chart-axis-text'
      });
      label.textContent = formatNumber(val, unit.length <= 2 ? unit : '');
      svg.appendChild(label);
    }

    // Zero baseline if chart crosses zero
    if (yMin < 0 && yMax > 0) {
      const yZero = yScale(0);
      svg.appendChild(
        svgEl('line', {
          x1: pad.left,
          x2: width - pad.right,
          y1: yZero,
          y2: yZero,
          class: 'chart-zero-line'
        })
      );
    }

    // X-axis labels
    const labelStride = labels.length > 9 && !expanded ? 2 : 1;
    labels.forEach((lbl, i) => {
      if (i % labelStride !== 0 && i !== labels.length - 1) return;
      const text = svgEl('text', {
        x: xPos(i),
        y: height - 8,
        'text-anchor': 'middle',
        class: 'chart-axis-text'
      });
      text.textContent = lbl;
      svg.appendChild(text);
    });

    // Series geometry
    if (type === 'bar') {
      const sCount = Math.max(visibleSeries.length, 1);
      const groupWidth = Math.min(xStep * 0.68, 54);
      const barWidth = Math.max(groupWidth / sCount - 4, 8);
      const yZero = yScale(0);

      visibleSeries.forEach((s, sIdx) => {
        (s.values || []).forEach((val, i) => {
          const cx = xPos(i);
          const x = cx - groupWidth / 2 + sIdx * (barWidth + 4);
          const yVal = yScale(val);
          const barY = val >= 0 ? yVal : yZero;
          const barH = Math.max(Math.abs(yZero - yVal), 2);
          const fill = val < 0 && visibleSeries.length === 1 ? '#e11d48' : s.color || '#0d9488';

          svg.appendChild(
            svgEl('rect', {
              x,
              y: barY,
              width: barWidth,
              height: barH,
              rx: 5,
              fill,
              class: 'chart-bar'
            })
          );
        });
      });
    } else {
      const defs = svgEl('defs');
      svg.appendChild(defs);

      visibleSeries.forEach((s) => {
        const pts = (s.values || []).map((val, i) => [xPos(i), yScale(val)]);
        if (!pts.length) return;

        const pathD = pts
          .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
          .join(' ');

        if (type === 'area') {
          const gradId = `grad-${Math.random().toString(36).slice(2, 8)}`;
          const grad = svgEl('linearGradient', {
            id: gradId,
            x1: '0',
            y1: '0',
            x2: '0',
            y2: '1'
          });
          grad.appendChild(
            svgEl('stop', { offset: '0%', 'stop-color': s.color || '#0284c7', 'stop-opacity': '0.32' })
          );
          grad.appendChild(
            svgEl('stop', { offset: '100%', 'stop-color': s.color || '#0284c7', 'stop-opacity': '0.02' })
          );
          defs.appendChild(grad);

          const areaD = `${pathD} L ${pts[pts.length - 1][0].toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${pts[0][0].toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
          svg.appendChild(svgEl('path', { d: areaD, fill: `url(#${gradId})` }));
        }

        svg.appendChild(
          svgEl('path', {
            d: pathD,
            fill: 'none',
            stroke: s.color || '#2563eb',
            'stroke-width': 2.6,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
          })
        );

        pts.forEach(([x, y]) => {
          svg.appendChild(
            svgEl('circle', {
              cx: x,
              cy: y,
              r: expanded ? 4 : 3,
              fill: s.color || '#2563eb',
              class: 'chart-point'
            })
          );
        });
      });
    }

    // Hover crosshair & hit zones
    const hoverLine = svgEl('line', {
      x1: 0,
      x2: 0,
      y1: pad.top,
      y2: pad.top + plotH,
      class: 'chart-crosshair',
      visibility: 'hidden'
    });
    svg.appendChild(hoverLine);

    const activeDots = visibleSeries.map((s) => {
      const dot = svgEl('circle', {
        r: 5.5,
        fill: s.color || '#2563eb',
        stroke: 'var(--surface-card)',
        'stroke-width': 2,
        visibility: 'hidden'
      });
      svg.appendChild(dot);
      return { series: s, dot };
    });

    const hitOverlay = svgEl('rect', {
      x: pad.left,
      y: pad.top,
      width: plotW,
      height: plotH,
      fill: 'transparent',
      class: 'chart-hit-area'
    });

    function showAtIndex(idx) {
      if (idx < 0 || idx >= labels.length) return;
      const cx = xPos(idx);
      hoverLine.setAttribute('x1', cx);
      hoverLine.setAttribute('x2', cx);
      hoverLine.setAttribute('visibility', 'visible');

      const rows = [];
      activeDots.forEach(({ series, dot }) => {
        const val = series.values?.[idx];
        if (typeof val === 'number') {
          dot.setAttribute('cx', cx);
          dot.setAttribute('cy', yScale(val));
          dot.setAttribute('visibility', 'visible');
          const swatchColor =
            type === 'bar' && val < 0 && visibleSeries.length === 1
              ? '#e11d48'
              : series.color || '#2563eb';
          rows.push(
            `<div class="chart-tooltip__row"><span class="chart-tooltip__swatch" style="background:${swatchColor}"></span><span>${series.name}</span><strong>${formatNumber(val, unit)}</strong></div>`
          );
        } else {
          dot.setAttribute('visibility', 'hidden');
        }
      });

      tooltip.innerHTML = `<div class="chart-tooltip__label">${labels[idx]}</div>${rows.join('')}`;
      tooltip.hidden = false;

      const pctX = (cx / width) * 100;
      tooltip.style.left = `${Math.min(Math.max(pctX, 14), 84)}%`;
      tooltip.style.top = '10px';
    }

    function hideTooltip() {
      hoverLine.setAttribute('visibility', 'hidden');
      activeDots.forEach(({ dot }) => dot.setAttribute('visibility', 'hidden'));
      tooltip.hidden = true;
    }

    hitOverlay.addEventListener('pointermove', (ev) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((ev.clientX - rect.left) / rect.width) * width;
      const idx =
        type === 'bar'
          ? Math.floor((relX - pad.left) / xStep)
          : Math.round((relX - pad.left) / xStep);
      showAtIndex(Math.max(0, Math.min(labels.length - 1, idx)));
    });

    hitOverlay.addEventListener('pointerleave', hideTooltip);
    svg.appendChild(hitOverlay);

    stage.insertBefore(svg, tooltip);
  }

  renderLegend();
  renderSvg();

  return wrapper;
}
