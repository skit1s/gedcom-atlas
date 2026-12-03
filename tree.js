(() => {
  'use strict';

  const {index, layout, geometry, nearestLinks, highlightLinks} = window.AtlasKinship;

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const maximum = 2.8;
  function mount(viewport, {plan, saved, onScale, onMove, onPortrait}) {
    const chart = viewport.querySelector('.family-chart');
    const canvas = viewport.querySelector('.wires');
    const context = canvas.getContext('2d');
    const branches = new Map([...chart.querySelectorAll('[data-chart-branch]')].map(el => [el.dataset.chartBranch, el]));
    const units = new Map([...chart.querySelectorAll('[data-unit]')].map(el => [el.dataset.unit, {
      el, cards: [...el.querySelectorAll('.chart-person')]
    }]));
    const unlinked = chart.querySelector('.chart-unlinked');
    const unlinkedCards = [...(unlinked?.querySelectorAll('.chart-person') || [])];
    const boxes = new Map();
    const startKey = plan.primary.get(plan.focus);
    const closeFamily = plan.mode === 'family';
    const startBranch = plan.branches.find(branch => branch.start === plan.focus);
    const startParents = closeFamily
      ? startBranch?.families.find(family => family.partners.length && family.children.some(child => child.id === plan.focus))?.partners || []
      : [];
    const familiesByPerson = new Map();
    for (const branch of plan.branches) for (const family of branch.families) {
      for (const person of [...family.partners, ...family.children.map(child => child.id)]) {
        if (!familiesByPerson.has(person)) familiesByPerson.set(person, new Set());
        familiesByPerson.get(person).add(family);
      }
    }
    const abort = new AbortController();
    const listen = (target, event, handler, options = {}) =>
      target.addEventListener(event, handler, {...options, signal: abort.signal});
    const pointers = new Map();
    let width = 0, height = 0, chartWidth = 0, chartHeight = 0, frame = 0, color = '', traceColor = '';
    let tracedId = '', selectedId = '', selection = null, highlighted = {lines: [], junctions: []};
    let x = 0, y = 0, scale = 1, minimum = .2, fitScale = 1, moved = false;
    let touchTarget = null;
    let lines = [], junctions = [], startFamily;
    let portraitObserver;
    const visiblePortraits = new Set();

    function paint() {
      frame = 0;
      chart.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      if (context) {
        context.resetTransform();
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * x, dpr * y);
        const strokeWidth = scale < .4 ? .85 : 1.55;
        context.lineJoin = 'round';
        const left = -x / scale, right = (width - x) / scale, top = -y / scale, bottom = (height - y) / scale;
        function drawWires(wires, dots, tone, weight) {
          context.strokeStyle = context.fillStyle = tone;
          context.lineWidth = weight / scale;
          for (const wire of wires) {
            if (wire.right < left || wire.left > right || wire.bottom < top || wire.top > bottom) continue;
            context.setLineDash(wire.dashed ? [3 / scale, 3 / scale] : []);
            context.beginPath();
            context.moveTo(...wire.points[0]);
            if (wire.cuts) {
              const [[left,y],[right]] = wire.points;
              const radius = Math.min(7, 3 / scale);
              let start = left;
              for (const x of wire.cuts) {
                const from = clamp(x - radius, left, right), to = clamp(x + radius, left, right);
                if (from > start) context.lineTo(from, y);
                start = Math.max(start, to);
                context.moveTo(start, y);
              }
              context.lineTo(right, y);
            } else {
              context.lineTo(...wire.points[1]);
            }
            context.stroke();
          }
          context.beginPath();
          for (const joint of dots) {
            if (joint.x < left || joint.x > right || joint.y < top || joint.y > bottom) continue;
            const radius = Math.min(3.5, Math.max(1.9, 1.8 / scale));
            context.moveTo(joint.x + radius, joint.y);
            context.arc(joint.x, joint.y, radius, 0, Math.PI * 2);
          }
          context.fill();
        }
        drawWires(lines, junctions, color, strokeWidth);
        if (highlighted.lines.length) {
          drawWires(highlighted.lines, highlighted.junctions, traceColor, strokeWidth + (selection ? 1.2 : .8));
        }
      }
      onScale(scale, minimum, maximum);
      showPortraits();
    }

    function limit(value, visible, size) {
      return size <= visible ? (visible - size) / 2 : clamp(value, visible - size, 0);
    }
    function place(nextX, nextY, nextScale = scale) {
      scale = clamp(nextScale, minimum, maximum);
      x = limit(nextX, width, chartWidth * scale);
      y = limit(nextY, height, chartHeight * scale);
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function animateZoom(factor, fromX, fromY, toX = fromX, toY = fromY) {
      const nextScale = clamp(scale * factor, minimum, maximum);
      const ratio = nextScale / scale;
      place(toX + (x - fromX) * ratio, toY + (y - fromY) * ratio, nextScale);
    }
    function camera() {
      return {cx: (width / 2 - x) / scale, cy: (height / 2 - y) / scale, scale};
    }
    function restore(position) {
      const level = clamp(position.scale, minimum, maximum);
      place(width / 2 - position.cx * level, height / 2 - position.cy * level, level);
    }
    function fit() {
      onMove();
      restore({cx: chartWidth / 2, cy: chartHeight / 2, scale: fitScale});
    }
    function updateHighlights() {
      if (selection) {
        highlighted = highlightLinks({lines, junctions}, selection.membersByFamily);
        return;
      }
      const families = familiesByPerson.get(tracedId);
      const active = new Set(Array.from(families || [], family => family.id));
      highlighted = active.size
        ? {lines: lines.filter(wire => active.has(wire.family)), junctions: junctions.filter(dot => active.has(dot.family))}
        : {lines: [], junctions: []};
    }
    function trace(searchId, personId = '') {
      if (searchId === tracedId && personId === selectedId) return selection?.related;
      tracedId = searchId;
      if (personId !== selectedId) {
        selectedId = personId;
        selection = personId ? nearestLinks(personId, familiesByPerson.get(personId) || []) : null;
      }
      updateHighlights();
      if (!frame) frame = requestAnimationFrame(paint);
      return selection?.related;
    }
    function fitBox(box) {
      return Math.min(1, (width - 30) / box.width, (height - 30) / (box.bottom - box.top));
    }
    function reveal(key, readable = false) {
      const box = boxes.get(key);
      if (!box) return;
      onMove();
      const suitable = fitBox(box);
      restore({cx: box.x, cy: (box.top + box.bottom) / 2, scale: readable ? Math.max(scale, suitable) : scale});
    }
    const locate = (id, readable) => reveal(plan.primary.get(id), readable);
    function home() {
      let box = startFamily || boxes.get(startKey);
      if (!box) return fit();
      if (startParents.length) {
        const group = [box, ...startParents.map(id => boxes.get(plan.primary.get(id))).filter(Boolean)];
        const left = Math.min(...group.map(member => member.x - member.width / 2));
        const right = Math.max(...group.map(member => member.x + member.width / 2));
        const frame = {x: (left + right) / 2, width: right - left,
          top: Math.min(...group.map(member => member.top)), bottom: Math.max(...group.map(member => member.bottom))};
        if (fitBox(frame) >= .7) box = frame;
      }
      onMove();
      restore({cx: box.x, cy: (box.top + box.bottom) / 2, scale: fitBox(box)});
    }
    function position(element, left, top) {
      element.style.left = left + 'px';
      element.style.top = top + 'px';
    }
    function measureChart() {
      const metrics = {units: new Map(), headings: new Map()};
      for (const [id, branch] of branches) {
        const title = branch.querySelector('.branch-label');
        if (title) metrics.headings.set(id, {width: title.offsetWidth, height: title.offsetHeight});
      }
      const cardSize = card => ({key: card.dataset.occurrence, left: card.offsetLeft, top: card.offsetTop,
        width: card.offsetWidth, height: card.offsetHeight});
      const measureBox = (card, left, top) => boxes.set(card.key, {
        x: left + card.left + card.width / 2, width: card.width,
        top: top + card.top, bottom: top + card.top + card.height
      });
      for (const [id, {el, cards}] of units) {
        const offsets = cards.map(cardSize);
        const width = el.offsetWidth, height = el.offsetHeight;
        metrics.units.set(id, {width, height, cards: offsets});
      }
      if (unlinked) metrics.unlinked = {width: unlinked.offsetWidth, height: unlinked.offsetHeight};
      const isolated = unlinkedCards.map(cardSize);
      const size = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      const view = geometry(plan, metrics, size);
      const locations = new Map();
      for (const item of view.branches) {
        const branch = branches.get(item.start);
        locations.set(item.start, item);
        position(branch, item.left, item.top);
        branch.style.width = item.width + 'px';
        branch.style.height = item.height + 'px';
      }
      for (const item of view.units) {
        const el = units.get(item.key).el, parent = locations.get(item.branch);
        const unit = metrics.units.get(item.key);
        const left = item.left + parent.left, top = item.top + parent.top;
        position(el, item.left, item.top);
        for (const card of unit.cards) measureBox(card, left, top);
      }
      startFamily = view.home;
      if (unlinked) {
        position(unlinked, view.unlinked.left, view.unlinked.top);
        for (const card of isolated) measureBox(card, view.unlinked.left, view.unlinked.top);
      }
      chart.style.width = view.width + 'px';
      chart.style.height = view.height + 'px';
      return view;
    }
    function refresh() {
      const previous = width > 0 && camera();
      width = viewport.clientWidth;
      height = viewport.clientHeight;
      if (!width || !height) return;
      const view = measureChart();
      chartWidth = view.width;
      chartHeight = view.height;
      fitScale = Math.max(.00001, Math.min(1, width / chartWidth, height / chartHeight));
      minimum = Math.min(.32, fitScale);
      const css = getComputedStyle(viewport);
      const forced = matchMedia('(forced-colors: active)').matches;
      color = forced ? css.color : css.getPropertyValue('--rule').trim();
      traceColor = forced ? color : css.getPropertyValue('--brick').trim();
      lines = view.lines;
      junctions = view.junctions;
      updateHighlights();
      const preferredOverview = closeFamily ? .56 : .72;
      if (previous || saved) restore(previous || saved);
      else if (fitScale >= preferredOverview || !startKey) fit();
      else home();
    }

    const viewportObserver = new ResizeObserver(refresh);
    viewportObserver.observe(viewport);
    for (const {el} of units.values()) viewportObserver.observe(el);
    if (unlinked) viewportObserver.observe(unlinked);

    function showPortraits() {
      if (scale < .34) return;
      for (const portrait of visiblePortraits) {
        portraitObserver?.unobserve(portrait);
        onPortrait(portrait);
      }
      visiblePortraits.clear();
    }
    const portraits = chart.querySelectorAll('.node-photo');
    if (portraits.length && 'IntersectionObserver' in window) {
      portraitObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) visiblePortraits.add(entry.target);
          else visiblePortraits.delete(entry.target);
        }
        showPortraits();
      }, {root: viewport, rootMargin: '120px'});
      for (const portrait of portraits) portraitObserver.observe(portrait);
    } else {
      for (const portrait of portraits) onPortrait(portrait);
    }

    function point(event) {
      const bounds = viewport.getBoundingClientRect();
      return {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
    }
    const middle = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function beginDrag() {
      if (moved) return;
      moved = true;
      onMove();
      viewport.classList.add('is-dragging');
      for (const id of pointers.keys()) if (!viewport.hasPointerCapture(id)) viewport.setPointerCapture(id);
    }
    listen(viewport, 'pointerdown', event => {
      if (event.button !== 0) return;
      if (!pointers.size) {
        moved = false;
        touchTarget = null;
      }
      const origin = point(event), touch = event.pointerType === 'touch';
      const button = touch ? event.target.closest('button') : null;
      pointers.set(event.pointerId, {origin, last: origin, touch, button});
      if (pointers.size === 2) beginDrag();
    });
    listen(window, 'pointermove', event => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      const next = point(event);
      if (pointers.size > 1) {
        const [first, second] = pointers.values();
        if (pointer !== first && pointer !== second) return;
        const other = pointer === first ? second.last : first.last;
        const from = middle(pointer.last, other), to = middle(next, other);
        animateZoom(distance(next, other) / Math.max(1, distance(pointer.last, other)), from.x, from.y, to.x, to.y);
      } else {
        if (!moved && distance(next, pointer.origin) < (event.pointerType === 'touch' ? 8 : 5)) return;
        beginDrag();
        place(x + next.x - pointer.last.x, y + next.y - pointer.last.y);
      }
      pointer.last = next;
    });
    function finishPointer(event) {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      pointers.delete(event.pointerId);
      if (pointers.size) return;
      viewport.classList.remove('is-dragging');
      // A short touch stays actionable even if the browser suppresses the
      // compatibility click after a preceding pan or pinch.
      if (event.type !== 'pointerup' || moved || !pointer.touch || distance(point(event), pointer.origin) >= 8) return;
      const hit = document.elementFromPoint(event.clientX, event.clientY), button = pointer.button;
      if (button ? !button.contains(hit) : !viewport.contains(hit) || hit.closest('button')) return;
      touchTarget = button || viewport;
      button?.focus({preventScroll: true});
      touchTarget.click();
    }
    listen(window, 'pointerup', finishPointer);
    listen(window, 'pointercancel', finishPointer);
    listen(window, 'blur', () => {
      pointers.clear();
      viewport.classList.remove('is-dragging');
    });
    listen(viewport, 'click', event => {
      if (event.detail > 0 && (moved || touchTarget?.contains(event.target))) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, {capture: true});
    listen(viewport, 'contextmenu', event => {
      if (pointers.size && event.pointerType === 'touch') event.preventDefault();
    });
    listen(viewport, 'wheel', event => {
      if (!event.deltaX && !event.deltaY) return;
      event.preventDefault();
      onMove();
      const unit = event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? height : 1;
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        place(x - (event.deltaX || event.deltaY) * unit, y);
      } else {
        const {x: px, y: py} = point(event);
        animateZoom(Math.exp(clamp(-event.deltaY * unit * .0029, -.65, .65)), px, py);
      }
    }, {passive: false});
    function zoom(direction) {
      onMove();
      animateZoom(1.24 ** direction, width / 2, height / 2);
    }
    const shifts = {left: [58, 0], right: [-58, 0], up: [0, 58], down: [0, -58]};
    function pan(direction) {
      const shift = shifts[direction];
      if (!shift) return;
      onMove();
      place(x + shift[0], y + shift[1]);
    }
    listen(viewport, 'keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const direction=event.key.startsWith('Arrow')&&event.key.slice(5).toLowerCase();
      if (direction) pan(direction);
      else if (event.key === '+' || event.key === '=') zoom(1);
      else if (event.key === '-') zoom(-1);
      else if (event.key === '0') fit();
      else if (event.key === 'Home') home();
      else return;
      event.preventDefault();
    });
    listen(viewport, 'focusin', event => {
      const owner = event.target.closest('.chart-person');
      if (!owner || !event.target.matches(':focus-visible')) return;
      const b = owner.getBoundingClientRect(), v = viewport.getBoundingClientRect();
      if (b.left < v.left || b.right > v.right || b.top < v.top || b.bottom > v.bottom) reveal(owner.dataset.occurrence);
    });

    refresh();
    return {locate, zoom, fit, home, pan, refresh, trace, snapshot: camera,
      destroy() {
        abort.abort();
        viewportObserver.disconnect();
        portraitObserver?.disconnect();
        cancelAnimationFrame(frame);
      }};
  }

  window.AtlasTree = {index, layout, mount};
})();
