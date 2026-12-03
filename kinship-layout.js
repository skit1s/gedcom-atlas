(() => {
  'use strict';

  function index(model) {
    const people = new Map(model.persons.map(person => [person.id, person]));
    const memberships = new Map(model.persons.map(person => [person.id, []]));
    const families = [];
    for (const record of model.families) {
      const partners = new Set(record.partners.filter(id => people.has(id)));
      const children = record.childLinks.filter(({id}) => people.has(id) && !partners.has(id));
      if (partners.size + children.length < 2) continue;
      const family = {id: record.id, partners, children};
      families.push(family);
      for (const id of partners) memberships.get(id).push(family);
      for (const {id} of children) memberships.get(id).push(family);
    }
    return {people, memberships, families};
  }

  function relatives(graph, root) {
    const person = graph.people.get(root);
    if (!person) return new Map();
    const labels = new Map([[root, {role: 'anchor'}]]);
    for (const role of ['parents', 'partners', 'children']) {
      for (const edge of person[role]) if (!labels.has(edge.id)) labels.set(edge.id, {...edge, role});
    }
    for (const family of graph.memberships.get(root)) {
      if (family.partners.has(root)) continue;
      for (const child of family.children) if (!labels.has(child.id)) labels.set(child.id, {...child, role: 'siblings'});
    }
    const parents = new Set(person.parents.map(edge => edge.id));
    for (const id of parents) for (const family of graph.memberships.get(id)) {
      if (!family.partners.has(id)) continue;
      for (const child of family.children) {
        if (labels.has(child.id)) continue;
        const shared = new Set(graph.people.get(child.id).parents.map(edge => edge.id).filter(parent => parents.has(parent)));
        const [commonParent] = shared;
        const sex = graph.people.get(commonParent)?.sex;
        const parentRole = sex === 'M' ? 'sharedFather' : sex === 'F' ? 'sharedMother' : 'sharedParent';
        const role = shared.size > 1 ? 'siblings' : parentRole;
        labels.set(child.id, {...child, role});
      }
    }
    return labels;
  }

  function closeFamily(graph, root) {
    const groups = new Set();
    function include(ids, asPartner) {
      const result = new Set();
      for (const id of ids) for (const family of graph.memberships.get(id)) {
        if (family.partners.has(id) !== asPartner) continue;
        groups.add(family);
        result.add(family);
      }
      return [...result];
    }
    const partnersOf = families => new Set(families.flatMap(family => [...family.partners]));
    const parentFamilies = include([root], false);
    const parents = partnersOf(parentFamilies);
    const grandparentFamilies = include(parents, false);
    const parentsUnions = include(parents, true);
    const core = new Set([
      ...parentFamilies, ...grandparentFamilies, ...include([root], true),
      ...parentsUnions, ...include(partnersOf(grandparentFamilies), true)
    ]);
    // Add the households of siblings, aunts, uncles and children. Every
    // included family retains all of its recorded partners and children.
    include(new Set([...core].flatMap(family => family.children.map(child => child.id))), true);
    include(new Set(graph.people.get(root).partners.map(edge => edge.id)), false);
    // Give the other parent of a sibling the same immediate context.
    const coParents = [...partnersOf(parentsUnions.filter(family => family.children.length))].filter(id => !parents.has(id));
    include(coParents, false);
    include(coParents, true);
    const visible = new Set([root]);
    for (const family of groups) {
      for (const id of family.partners) visible.add(id);
      for (const child of family.children) visible.add(child.id);
    }
    return {groups, visible};
  }

  function limitedPeople(graph, root, mode, depth, labels) {
    if (!graph.people.has(root)) return new Set();
    const relationship = mode === 'up' ? 'parents' : 'children';
    const visible = new Set([root]);
    let current = [root];
    for (let generation = 1; generation <= depth && current.length; generation++) {
      const next = [];
      for (const person of current) {
        for (const edge of graph.people.get(person)[relationship]) {
          if (visible.has(edge.id)) continue;
          visible.add(edge.id);
          next.push(edge.id);
          if (!labels.has(edge.id)) labels.set(edge.id, {...edge, role: mode === 'up' ? 'ancestor' : 'descendant'});
        }
      }
      current = next;
    }
    return visible;
  }

  // Traverse the incidence graph. A family assigns one level to its partners
  // and the next level to its children. A second path may reach an existing person.
  function component(graph, start, visible, remaining, scope) {
    const discovered = new Map([[start, 0]]);
    const visitedFamilies = new Set();
    const families = [];
    remaining.delete(start);
    function visit(id, level) {
      if (!remaining.delete(id)) return;
      discovered.set(id, level);
    }
    for (const [id, level] of discovered) {
      const groups = graph.memberships.get(id);
      // Follow parents first so the selected person's own line keeps priority.
      for (const asPartner of [false, true]) {
        for (const family of groups) {
          if (asPartner !== family.partners.has(id) || visitedFamilies.has(family) || (scope && !scope.has(family))) continue;
          visitedFamilies.add(family);
          const partners = [...family.partners].filter(person => visible.has(person));
          const children = family.children.filter(child => visible.has(child.id));
          if (partners.length + children.length < 2) continue;
          const parentLevel = asPartner ? level : level - 1;
          families.push({id: family.id, level: parentLevel, partners, children});
          for (const partner of partners) visit(partner, parentLevel);
          for (const child of children) visit(child.id, parentLevel + 1);
        }
      }
    }
    return {start, discovered, families};
  }

  function layout(graph, {root, mode, depth}) {
    const labels = relatives(graph, root);
    const wide = mode === 'all' || mode === 'branch';
    const close = mode === 'family' && graph.people.has(root) ? closeFamily(graph, root) : null;
    const visible = wide ? new Set(graph.people.keys()) : (close?.visible ?? limitedPeople(graph, root, mode, depth, labels));
    const remaining = new Set(visible);
    const primary = new Map();
    let nextCard = 0;

    function makeBranch({start, discovered, families}) {
      const units = [...discovered].map(([id, level]) => {
        const key = String(++nextCard);
        primary.set(id, key);
        return {key, level, cards: [{key, id, ...labels.get(id)}]};
      });
      return {start, count: discovered.size, units, families};
    }

    const branches = [], unlinked = [];
    if (remaining.has(root)) branches.push(makeBranch(component(graph, root, visible, remaining, close?.groups)));
    if (mode !== 'branch') {
      const other = [];
      for (const id of remaining) {
        const group = component(graph, id, visible, remaining, close?.groups);
        if (mode === 'all' && group.discovered.size === 1) {
          const key = String(++nextCard);
          unlinked.push({id, key});
          primary.set(id, key);
        } else {
          other.push(makeBranch(group));
        }
      }
      other.sort((a, b) => b.count - a.count);
      branches.push(...other);
    }
    return {branches, unlinked, primary, mode, focus: root || branches[0]?.start || unlinked[0]?.id};
  }

  function pack(items, gap) {
    if (!items.length) return {width: 0, height: 0, placements: []};
    const area = items.reduce((sum, item) => sum + (item.width + gap) * (item.height + gap), 0);
    const widest = Math.max(...items.map(item => item.width));
    const balanced = Math.sqrt(area * 1.45);
    const targets = new Set([widest, Math.max(widest, balanced), Math.max(widest * 1.34, balanced * 1.28),
      Math.max(widest * 1.58, balanced * 1.58)]);
    let best, bestSize = Infinity;
    for (const limit of targets) {
      let x = 0, y = 0, width = 0, height = 0;
      const placements = [];
      for (const item of items) {
        if (x && x + item.width > limit) {
          x = 0;
          y += height + gap;
          height = 0;
        }
        placements.push({item, x, y});
        width = Math.max(width, x + item.width);
        height = Math.max(height, item.height);
        x += item.width + gap;
      }
      const extent = y + height;
      const size = Math.max(width / 1.45, extent);
      if (size < bestSize) {
        bestSize = size;
        best = {width, height: extent, placements};
      }
    }
    return best;
  }

  function geometry(plan, metrics, scaleUnit) {
    const gap = Math.round(30 * scaleUnit);
    const compact = plan.mode === 'family';
    const margin = Math.round((compact ? 18 : 24) * scaleUnit);
    const layers = plan.branches.map(branch => {
      const heading = metrics.headings.get(branch.start);
      const top = heading ? heading.height + gap * .65 : 0;
      const diagram = window.AtlasConnected.arrange(branch, metrics.units, scaleUnit, compact);
      return {branch, diagram, top, width: Math.max(diagram.width, heading?.width || 0), height: diagram.height + top};
    });
    if (plan.unlinked.length) layers.push({...metrics.unlinked, unlinked: true});
    const outer = pack(layers, gap * 2.5);
    const branches = [], units = [], lines = [], junctions = [];
    let unlinked, home;
    for (const {item: layer, x: groupX, y: groupY} of outer.placements) {
      const left = groupX + margin, top = groupY + margin;
      if (layer.unlinked) {
        unlinked = {left, top};
        continue;
      }
      const {branch, diagram} = layer;
      const body = top + layer.top;
      branches.push({start: branch.start, left, top, width: layer.width, height: layer.height});
      for (const unit of diagram.units) units.push({...unit, top: unit.top + layer.top, branch: branch.start});
      const movePorts = ports => ports?.map(({x, member}) => ({x: x + left, member}));
      for (const {family, points, dashed, cuts, member, ports} of diagram.lines) {
        const [[x0, y0], [x1, y1]] = points.map(([x, y]) => [x + left, y + body]);
        lines.push({family, points: [[x0,y0],[x1,y1]], dashed, member, ports: movePorts(ports), cuts: cuts?.map(x => x + left),
          left: Math.min(x0,x1), right: Math.max(x0,x1), top: Math.min(y0,y1), bottom: Math.max(y0,y1)});
      }
      for (const joint of diagram.junctions) junctions.push({
        ...joint, x: joint.x + left, y: joint.y + body, ports: movePorts(joint.ports)
      });
      if (branch.start === plan.focus) home = {
        x: left + (diagram.home.left + diagram.home.right) / 2,
        width: diagram.home.right - diagram.home.left,
        top: diagram.home.top + body, bottom: diagram.home.bottom + body
      };
    }
    return {width: outer.width + 2 * margin, height: outer.height + 2 * margin, branches, units, unlinked, lines, junctions, home};
  }

  function nearestLinks(person, families) {
    const related = new Set(), membersByFamily = new Map();
    for (const family of families) {
      let neighbours;
      if (family.partners.includes(person)) neighbours = family.children.map(child => child.id);
      else if (family.children.some(child => child.id === person)) neighbours = family.partners;
      if (!neighbours?.length) continue;
      membersByFamily.set(family.id, new Set([person, ...neighbours]));
      for (const id of neighbours) related.add(id);
    }
    return {related, membersByFamily};
  }

  function linkSpan(ports, members) {
    let left = Infinity, right = -Infinity;
    for (const {x, member} of ports) {
      // A null member is the common port where a pair meets the child lines.
      if (member !== null && !members.has(member)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return {left, right};
  }

  function highlightLinks(diagram, membersByFamily) {
    const lines = [], junctions = [];
    if (!membersByFamily.size) return {lines, junctions};
    for (const wire of diagram.lines) {
      const members = membersByFamily.get(wire.family);
      if (!members) continue;
      if (!wire.ports) {
        if (wire.member === null || members.has(wire.member)) lines.push(wire);
        continue;
      }
      const {left, right} = linkSpan(wire.ports, members);
      if (left < right) lines.push({...wire, left, right, points: [[left,wire.top],[right,wire.top]]});
    }
    for (const joint of diagram.junctions) {
      const members = membersByFamily.get(joint.family);
      if (!members) continue;
      if (joint.ports) {
        const {left, right} = linkSpan(joint.ports, members);
        if (joint.x < left || joint.x > right) continue;
      }
      junctions.push(joint);
    }
    return {lines, junctions};
  }

  window.AtlasKinship = {index, layout, geometry, nearestLinks, highlightLinks};
})();
