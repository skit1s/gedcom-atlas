(() => {
  'use strict';

  function partnersInOrder(people, pairs, focus) {
    if (people.length < 3) return people;
    const center = people.find(person => person.id === focus) ||
      people.reduce((best, person) => pairs.get(person.id).size > pairs.get(best.id).size ? person : best);
    const ordered = [center];
    for (const person of people) {
      if (person === center) continue;
      if (ordered.length > 16) {
        ordered.push(person);
        continue;
      }
      let best = ordered.length;
      let lowest = Infinity;
      for (let index = 0; index <= ordered.length; index++) {
        let cost = 0;
        for (const [i, other] of ordered.entries()) {
          if (pairs.get(person.id).has(other.id)) cost += (i + (i >= index ? 1 : 0) - index) ** 2;
          for (let j = i + 1; j < ordered.length; j++) {
            if (pairs.get(other.id).has(ordered[j].id)) cost += (j - i + (i < index && j >= index ? 1 : 0)) ** 2;
          }
        }
        if (cost < lowest) {
          best = index;
          lowest = cost;
        }
      }
      ordered.splice(best, 0, person);
    }
    return ordered;
  }

  // Spouses on a shared level occupy a block. Siblings keep the order of the
  // child entries in their family, with their own partner blocks alongside.
  function makeRows(branch, metrics, unit, spacing) {
    const people = new Map(branch.units.map(block => {
      const {id} = block.cards[0];
      return [id, {id, block, size: metrics.get(block.key), neighbours: []}];
    }));
    const pairs = new Map([...people.keys()].map(id => [id, new Set()]));
    for (const family of branch.families) {
      const partners = family.partners.map(id => people.get(id));
      const children = family.children.map(child => people.get(child.id));
      for (const parent of partners) {
        const peers = partners.filter(peer => peer !== parent);
        for (const peer of peers) {
          if (peer.block.level === parent.block.level) pairs.get(parent.id).add(peer.id);
          else parent.neighbours.push([peer]);
        }
        if (children.length) parent.neighbours.push(children);
      }
      for (const child of children) if (partners.length) child.neighbours.push(partners);
    }
    const min = Math.min(...branch.units.map(block => block.level));
    const max = Math.max(...branch.units.map(block => block.level));
    const rows = Array.from({length: max - min + 1}, (_, index) => ({index, people: [], groups: []}));
    for (const person of people.values()) {
      person.row = rows[person.block.level - min];
      person.row.people.push(person);
    }
    for (const row of rows) {
      const joined = new Set();
      const households = [];
      for (const person of row.people) {
        if (joined.has(person.id)) continue;
        const ids = new Set([person.id]);
        for (const id of ids) for (const partner of pairs.get(id)) ids.add(partner);
        for (const id of ids) joined.add(id);
        const members = partnersInOrder([...ids].map(id => people.get(id)), pairs, branch.start);
        const household = {members, width: 0, height: 0};
        for (const member of members) {
          member.household = household;
          member.inset = household.width;
          household.width += member.size.width + spacing.partners;
          household.height = Math.max(household.height, member.size.height);
        }
        household.width -= spacing.partners;
        households.push(household);
      }
      row.households = households;
      row.height = Math.max(0, ...households.map(block => block.height)) + 10 * unit;
    }
    for (const family of branch.families) for (const [order, child] of family.children.entries()) {
      const member = people.get(child.id), house = member.household;
      if (!house.origin || member.id === branch.start) house.origin = {family, member, order};
    }
    for (const row of rows) {
      const siblings = new Map();
      for (const house of row.households) {
        const owner = house.origin?.family || house;
        if (!siblings.has(owner)) siblings.set(owner, []);
        siblings.get(owner).push(house);
      }
      for (const group of siblings.values()) {
        if (group.length > 1) group.sort((a, b) => a.origin.order - b.origin.order);
        let width = 0;
        for (const house of group) {
          house.inGroup = width;
          width += house.width + spacing.siblings;
        }
        const origin = group[0].origin?.family;
        const parents = origin?.partners.map(id => people.get(id)) || [];
        const fromPreviousRow = parents.length > 0 && parents.every(parent => parent.row.index === row.index - 1);
        row.groups.push({
          households: group, width: width - spacing.siblings, center: 0,
          parents: fromPreviousRow ? parents : [],
          children: fromPreviousRow ? group.map(house => house.origin.member) : []
        });
      }
    }
    return {rows, people, min};
  }

  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const centerOf = person => person.x + person.size.width / 2;
  const offsetIn = (person, group) => person.household.inGroup + person.inset + person.size.width / 2 - group.width / 2;

  // Weighted placement with a minimum gap between sibling groups. Consecutive
  // groups whose preferred positions collide move together as a block.
  function setCenters(row, gap, scores, weights) {
    const intervals = [];
    let distance = 0;
    for (const group of row.groups) {
      const origin = distance + group.width / 2;
      const wanted = scores?.get(group) ?? origin;
      intervals.push({bias: wanted - origin, weight: weights?.get(group) ?? 1, members: [{group, origin}]});
      distance += group.width + gap;
      while (intervals.length > 1 && intervals.at(-2).bias > intervals.at(-1).bias) {
        const b = intervals.pop(), a = intervals.at(-1);
        const weight = a.weight + b.weight;
        a.bias = (a.bias * a.weight + b.bias * b.weight) / weight;
        a.weight = weight;
        a.members = a.members.concat(b.members);
      }
    }
    for (const interval of intervals) for (const {group, origin} of interval.members) {
      group.center = origin + interval.bias - (scores ? 0 : (distance - gap) / 2);
      for (const house of group.households) {
        house.x = group.center - group.width / 2 + house.inGroup;
        for (const person of house.members) person.x = house.x + person.inset;
      }
    }
  }

  function placeRows(rows, gap) {
    const preferred = group => {
      const wishes = [];
      for (const house of group.households) for (const person of house.members) {
        const offset = offsetIn(person, group);
        for (const relatives of person.neighbours) {
          wishes.push(mean(relatives.map(centerOf)) - offset);
        }
      }
      return wishes.length ? mean(wishes) : group.center;
    };
    for (const row of rows) setCenters(row, gap);
    const reversed = [...rows].reverse();
    for (const scan of [rows, reversed, rows, reversed]) for (const row of scan) {
      const scores = new Map(row.groups.map(group => [group, preferred(group)]));
      row.groups.sort((a, b) => scores.get(a) - scores.get(b));
      setCenters(row, gap, scores);
    }
    // Anchor each row to the parents above it, giving recorded parent groups
    // priority when the preferred positions would overlap.
    for (const row of rows) {
      if (!row.groups.some(group => group.parents.length)) continue;
      const scores = new Map(), weights = new Map();
      for (const group of row.groups) {
        const {parents, children} = group;
        const wanted = parents.length ? mean(parents.map(centerOf)) - mean(children.map(child => offsetIn(child, group))) : group.center;
        scores.set(group, wanted);
        if (parents.length) weights.set(group, 8);
      }
      row.groups.sort((a, b) => scores.get(a) - scores.get(b));
      setCenters(row, gap, scores, weights);
    }
    for (const row of rows) for (const person of row.people) {
      person.inRow = (row.height - person.household.height) * .35;
    }
  }

  function arrange(branch, metrics, unit, compact) {
    const spacing = {
      partners: unit * (compact ? 20 : 24),
      siblings: unit * (compact ? 26 : 32),
      groups: unit * (compact ? 36 : 54)
    };
    const {rows, people, min} = makeRows(branch, metrics, unit, spacing);
    placeRows(rows, spacing.groups);
    const extra = (compact ? 20 : 24) * unit, clearance = 8 * unit;
    const left = Math.min(...[...people.values()].map(person => person.x)) - extra;
    const right = Math.max(...[...people.values()].map(person => person.x + person.size.width)) + extra;
    const bands = Array.from({length: rows.length + 1}, () => ({requests: [], used: [], tracks: []}));
    const after = row => bands[row + 1];
    const paths = [], junctions = [], corridors = [];

    function reserve(wanted, bounds, channels, family) {
      const used = channels.flatMap(channel => channel.used).filter(item => item.family !== family);
      let best = wanted, distance = Infinity;
      let nearest = wanted, fallback = Infinity;
      for (const [from, to] of bounds) {
        if (to < from) continue;
        const fitted = Math.min(to, Math.max(from, wanted));
        if (Math.abs(fitted - wanted) < fallback) {
          fallback = Math.abs(fitted - wanted);
          nearest = fitted;
        }
        for (const x of [fitted, from, to, ...used.flatMap(item => [item.x - clearance, item.x + clearance])]) {
          const error = Math.abs(x - wanted);
          if (error >= distance || x < from || x > to || used.some(item => Math.abs(item.x - x) < clearance - .001)) continue;
          distance = error;
          best = x;
        }
      }
      if (distance === Infinity) best = nearest;
      for (const channel of channels) channel.used.push({x: best, family});
      return best;
    }

    for (const row of rows) {
      row.gaps = [];
      let x = left - extra;
      const houses = [...row.households].sort((a,b) => a.x - b.x);
      for (const house of houses) {
        row.gaps.push([x, house.x - clearance]);
        x = house.x + house.width + clearance;
      }
      row.gaps.push([x, right + extra]);
    }

    function request(channel, family, stems, hub = null, dashed = false) {
      const x = stems.map(end => end.x);
      if (hub !== null) x.push(hub);
      channel.requests.push({family, stems, hub, left: Math.min(...x), right: Math.max(...x), dashed});
    }

    const directPairs = new Set();
    const families = branch.families.map(family => {
      const band = family.level - min;
      const partners = family.partners.map(id => people.get(id)).sort((a, b) => a.x - b.x);
      const [a, b] = partners;
      const pair = JSON.stringify(family.partners.slice().sort());
      const direct = partners.length === 2 && a.household === b.household &&
        a.row.index === band && b.row === a.row && Math.abs(b.x - a.x - a.size.width - spacing.partners) < .01 && !directPairs.has(pair);
      let x;
      if (direct) {
        directPairs.add(pair);
        x = (a.x + a.size.width + b.x) / 2;
        after(band).used.push({x, family: family.id});
      }
      return {family, band, partners, direct, x};
    });

    for (const group of families) {
      const {family, band, partners, direct} = group;
      const children = family.children.map(child => ({...child, person: people.get(child.id)}));
      const anchors = partners.length ? partners : children.map(child => child.person);
      const middle = mean(anchors.map(centerOf));
      const bandArea = after(band);
      const x = direct ? group.x : reserve(middle, [[left, right]], [bandArea], family.id);
      const ends = [];

      function route(person, dashed) {
        const start = person.row.index;
        const down = start <= band, first = down ? start : start - 1;
        const pad = 11 * unit;
        const wanted = Math.min(person.x + person.size.width - pad, Math.max(person.x + pad, x));
        const port = reserve(wanted, [[person.x + pad, person.x + person.size.width - pad]], [after(first)], family.id);
        const member = person.id;
        let end = {x: port, row: person.row, person, member, bottom: down, dashed};
        const step = down ? 1 : -1;
        for (let cursor = first; cursor !== band; cursor += step) {
          const row = rows[down ? cursor + 1 : cursor];
          const fraction = Math.abs(cursor + step - first) / (Math.abs(band - first) + 1);
          const slot = reserve(port + (x - port) * fraction, row.gaps, [after(cursor), after(cursor + step)], family.id);
          request(after(cursor), family.id, [end, {x: slot, row, member, bottom: !down, dashed}], null, dashed);
          corridors.push({x: slot, row, family: family.id, member, dashed});
          end = {x: slot, row, member, bottom: down, dashed};
        }
        ends.push(end);
      }
      if (direct) {
        const [a,b] = partners;
        group.joinY = a.inRow + Math.min(a.size.height, b.size.height) / 2;
        if (children.length) ends.push({x, row:a.row, y: group.joinY, member: null});
      } else {
        for (const partner of partners) route(partner, false);
      }
      for (const child of children) route(child.person, child.kind === 'adopted' || child.kind === 'foster' || child.status === 'challenged');
      if (ends.length) request(bandArea, family.id, ends, direct ? null : x);
    }

    // Horizontal spans from unrelated families use separate tracks wherever
    // their intervals overlap. Card and junction positions stay untouched.
    let top = 0;
    for (const [index, band] of bands.entries()) {
      band.requests.sort((a,b) => a.left - b.left || a.right - b.right);
      for (const edge of band.requests) {
        let track = band.tracks.findIndex(right => right + clearance < edge.left);
        if (track < 0) track = band.tracks.length;
        band.tracks[track] = edge.right;
        edge.y = top + unit * (20 + 10 * track);
      }
      top += unit * (band.requests.length ? 40 + 10 * (band.tracks.length - 1) : 12);
      const row = rows[index];
      if (row) {
        row.top = top;
        top += row.height;
      }
    }

    function line(family, x0, y0, x1, y1, route) {
      if (x0 === x1 && y0 === y1) return null;
      const item = {family, points: [[x0,y0],[x1,y1]], ...route};
      paths.push(item);
      return item;
    }
    for (const group of families) if (group.direct) {
      const [a,b] = group.partners;
      const y = a.row.top + group.joinY;
      // The pair meets at one junction, but each half leads to a different parent.
      line(group.family.id, a.x + a.size.width, y, group.x, y, {member: a.id});
      line(group.family.id, group.x, y, b.x, y, {member: b.id});
      junctions.push({x: group.x, y, family: group.family.id});
    }
    for (const corridor of corridors) {
      const {family, row, x, member, dashed} = corridor;
      line(family, x, row.top, x, row.top + row.height, {member, dashed});
    }
    for (const band of bands) {
      const across = [], down = [];
      for (const edge of band.requests) {
        const ports = edge.stems.map(({x, member}) => ({x, member}));
        const flat = line(edge.family, edge.left, edge.y, edge.right, edge.y, {ports, dashed: edge.dashed});
        if (flat) across.push(flat);
        if (edge.hub !== null) junctions.push({x: edge.hub, y: edge.y, family: edge.family, ports});
        for (const end of edge.stems) {
          const {person, row, x, bottom} = end;
          const y = row.top + (end.y ?? (person
            ? person.inRow + (bottom ? person.size.height : 0)
            : bottom ? row.height : 0));
          const stem = line(edge.family, x, y, x, edge.y, {member: end.member, dashed: end.dashed});
          if (stem) down.push(stem);
        }
      }
      for (const segment of across) {
        const [[left,y],[right]] = segment.points;
        const cuts = [];
        for (const vertical of down) {
          const [[x,a],[,b]] = vertical.points;
          if (segment.family !== vertical.family && x > left && x < right && y > Math.min(a,b) && y < Math.max(a,b)) cuts.push(x);
        }
        if (cuts.length) segment.cuts = [...new Set(cuts)].sort((a,b) => a - b);
      }
    }
    const units = [...people.values()].map(person => ({
      key: person.block.key, left: person.x, top: person.row.top + person.inRow
    }));
    const focus = people.get(branch.start);
    const home = {left: focus.x, right: focus.x + focus.size.width, top: focus.row.top + focus.inRow,
      bottom: focus.row.top + focus.inRow + focus.size.height};
    if (focus.household.members.length > 1) {
      const candidates = families.filter(group => group.direct && group.partners.includes(focus));
      const partner = candidates[0]?.partners.find(person => person !== focus);
      if (partner) {
        home.left = Math.min(home.left, partner.x);
        home.right = Math.max(home.right, partner.x + partner.size.width);
        home.bottom = Math.max(home.bottom, home.top + partner.size.height);
      }
    }
    const start = Math.min(left, ...paths.flatMap(path => path.points.map(([x]) => x)));
    const end = Math.max(right, ...paths.flatMap(path => path.points.map(([x]) => x)));
    for (const item of units) item.left -= start;
    const movePorts = ports => ports?.map(({x, member}) => ({x: x - start, member}));
    for (const path of paths) {
      for (const point of path.points) point[0] -= start;
      if (path.cuts) path.cuts = path.cuts.map(x => x - start);
      if (path.ports) path.ports = movePorts(path.ports);
    }
    for (const dot of junctions) {
      dot.x -= start;
      if (dot.ports) dot.ports = movePorts(dot.ports);
    }
    home.left -= start;
    home.right -= start;
    return {width: end - start, height: top, units, lines: paths, junctions, home};
  }

  window.AtlasConnected = {arrange};
})();
