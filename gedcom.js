/* Local reader for the viewer. No network or storage APIs are used here. */
(() => {
  'use strict';

  const individualFacts = new Set(('BIRT CHR CHRA DEAT BURI CREM ADOP BAPM BARM BASM BLES CENS CONF ' +
    'EMIG FCOM GRAD IMMI NATU ORDN PROB RETI WILL EVEN CAST DSCR EDUC FACT IDNO NATI NCHI NMR ' +
    'OCCU PROP RELI RESI SSN TITL BAPL CONL ENDL INIL SLGC').split(' '));
  const familyFacts = new Set('ANUL CENS DIV DIVF ENGA MARB MARC MARL MARR MARS RESI EVEN FACT NCHI SLGS'.split(' '));
  const attributes = new Set('CAST DSCR EDUC FACT IDNO NATI NCHI NMR OCCU PROP RELI RESI SSN TITL'.split(' '));
  const ordinances = new Set('BAPL CONL ENDL INIL SLGC SLGS'.split(' '));
  const imageTypes = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif'};
  const imageMimes = new Set(Object.values(imageTypes));
  const MiB = 1024 * 1024;
  const maxArchive = 256 * MiB;
  const maxText = 48 * MiB;
  const maxEntries = 25000;
  const scope = typeof window === 'undefined' ? self : window;
  const imageMime = name => {
    const extension = name.split('.').pop().toLowerCase();
    return Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : '';
  };
  const nonEmpty = array => [...new Set(array.filter(value => typeof value === 'string' && value.trim()))];
  const children = (node, tag) => node ? node.children.filter(child => child.tag === tag) : [];
  const first = (node, tag) => node?.children.find(child => child.tag === tag);
  const isPointer = value => /^@[^@\s]+@$/.test(value);
  function pointer(node) {
    const value = node?.value.trim() || '';
    return isPointer(value) ? value : '';
  }
  const lineText = node => node.decoded ?? (isPointer(node.value) ? '' : node.value);

  function problem(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  function content(node) {
    if (!node) return '';
    let result = lineText(node);
    for (const child of node.children) {
      if (child.tag === 'CONT') result += '\n' + lineText(child);
      if (child.tag === 'CONC') result += lineText(child);
    }
    return result;
  }

  const field = (node, tag) => content(first(node, tag));

  function comparisonKey(value) {
    return String(value || '').normalize('NFKC').toLowerCase()
      .replace(/(\p{L})\.(?=[\s,;]|$)/gu, '$1').replace(/[\s,;]+/gu, ' ').trim();
  }

  function postalAddress(node) {
    let address = content(node).trim();
    for (const tag of ['ADR1','ADR2','ADR3','CITY','STAE','POST','CTRY']) {
      const part = field(node, tag).trim();
      if (part && !(' ' + comparisonKey(address) + ' ').includes(' ' + comparisonKey(part) + ' ')) {
        address = address ? address + ', ' + part : part;
      }
    }
    return address;
  }

  function recordsFrom(text) {
    const data = String(text).replace(/^\uFEFF/, '');
    const lines = data.split(/\r\n|\n|\r/);
    const records = [], escaped = [];
    const byId = new Map();
    const stack = [];
    let recordStart = 0;
    function finish(end) {
      if (records.length) records[records.length - 1].raw = lines.slice(recordStart, end).join('\n');
    }
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (!line.trim()) continue;
      const match = /^\s*(\d{1,2})[ \t]+(?:(@[^@\s]+@)[ \t]+)?([A-Za-z_][A-Za-z_0-9]*)(?:[ \t](.*))?$/.exec(line);
      if (!match) throw problem('invalidGedcom');
      const level = Number(match[1]);
      const node = {id: match[2] || '', tag: match[3].toUpperCase(), value: match[4] || '', children: []};
      if (node.value.includes('@@')) escaped.push(node);
      if (level === 0) {
        finish(index);
        recordStart = index;
        records.push(node);
        if (node.id) {
          if (byId.has(node.id)) throw problem('duplicateId');
          byId.set(node.id, node);
        }
      } else {
        if (!stack[level - 1]) throw problem('invalidGedcom');
        stack[level - 1].children.push(node);
      }
      stack.length = level;
      stack[level] = node;
    }
    finish(lines.length);
    if (!records.some(record => record.tag === 'INDI')) throw problem('noPeople');
    return {records, byId, escaped};
  }

  function noteTarget(node, byId) {
    const reference = node.tag === 'SNOTE' || isPointer(node.value) ? pointer(node) : '';
    const target = byId.get(reference);
    return ['SNOTE', 'NOTE'].includes(target?.tag) ? target : null;
  }

  function linkedNote(node, byId) {
    return content(noteTarget(node, byId) || node);
  }

  function notes(node, byId) {
    return nonEmpty(node.children.filter(c => c.tag === 'NOTE' || c.tag === 'SNOTE').map(note => linkedNote(note, byId)));
  }

  function citationReferences(node, byId, attachments) {
    return children(node, 'SOUR').map(citation => {
      const ref = isPointer(citation.value) ? citation.value : '';
      const source = byId.get(ref);
      const linked = source?.tag === 'SOUR';
      const literal = content(citation);
      const data = first(citation, 'DATA');
      return {
        id: linked ? source.id : literal ? 'inline:' + literal : '',
        title: linked ? field(source, 'TITL') || field(source, 'ABBR') : literal,
        missing: Boolean(ref && ref !== '@VOID@' && !linked),
        page: field(citation, 'PAGE'),
        texts: nonEmpty([...children(data, 'TEXT'), ...children(citation, 'TEXT')].map(content)),
        notes: notes(citation, byId), recorded: field(data, 'DATE'), quality: field(citation, 'QUAY'),
        media: attachments ? children(citation, 'OBJE').flatMap(attachments.from) : []
      };
    });
  }

  function citationLines(refs) {
    return nonEmpty(refs.map(ref => nonEmpty([ref.title, ref.page, ...ref.texts]).join(' · ')));
  }
  function citedNotes(node, byId, attachments) {
    return node.children.filter(n => n.tag === 'NOTE' || n.tag === 'SNOTE').map(n => {
      const target = noteTarget(n, byId);
      const references = citationReferences(n, byId, attachments);
      if (target) references.push(...citationReferences(target, byId, attachments));
      return {note: content(target || n), references};
    }).filter(item => item.references.length);
  }

  function personName(node) {
    const written = content(node).replace(/\//g, '').trim();
    return written || ['NPFX', 'GIVN', 'SPFX', 'SURN', 'NSFX'].map(tag => field(node, tag)).filter(Boolean).join(' ');
  }

  function coordinate(value, axis) {
    const limit = axis === 'lat' ? 90 : 180;
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    const match = /^([NSEW])?([+-]?\d+(?:\.\d+)?)$/i.exec(String(value ?? '').trim());
    if (!match) return undefined;
    const hemisphere = (match[1] || '').toUpperCase();
    if (hemisphere && (!(axis === 'lat' ? 'NS' : 'EW').includes(hemisphere) || /^[+-]/.test(match[2]))) return undefined;
    const number = Number(match[2]) * (hemisphere === 'S' || hemisphere === 'W' ? -1 : 1);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : undefined;
  }

  // Public-map coordinates describe a neighbourhood, never a building. The
  // original data stays in the local raw record; longitude cells scale with latitude.
  function overviewPoint(lat, lon) {
    const latGrid = 0.01;
    const showLat = Math.max(-90, Math.min(90, Math.round(lat / latGrid) * latGrid));
    const lonGrid = latGrid / Math.max(0.01, Math.cos(showLat * Math.PI / 180));
    const showLon = Math.max(-180, Math.min(180, Math.round(lon / lonGrid) * lonGrid));
    return {lat: Number(showLat.toFixed(4)), lon: Number(showLon.toFixed(4))};
  }

  function mapLabel(place) {
    // PLAC may include a house even though ADDR is a separate GEDCOM field.
    // Only a local card retains the original. For an ambiguous numbered
    // component, the map falls back to the higher jurisdiction, if available.
    return String(place || '').split(',').map(part => {
      let clean = part.trim();
      if (!/\d/.test(clean)) return clean;
      clean = clean.replace(/(?:^|\s)(?:д(?:ом)?\.?|кв(?:артира)?\.?|корп(?:ус)?\.?|строение|стр\.?|участок|номер|№|house|apt\.?|apartment|flat|unit|no\.?)\s*\d.*$/iu, '').trim();
      if (/^\d+[\p{L}\d.-]*(?:\/\d+)?$/u.test(clean)) return '';
      if (/^\d+[a-z]?(?:[-/]\d+)?\s+.+\b(?:street|st\.?|road|rd\.?|avenue|ave\.?|lane|drive|square|boulevard)$/iu.test(clean)) {
        return clean.replace(/^\d+[a-z]?(?:[-/]\d+)?\s+/iu, '');
      }
      return clean.replace(/\s+\d{1,3}[a-zа-я]?(?:[-/]\d+)?$/iu, '').trim();
    }).filter(Boolean).join(', ');
  }

  function attachPoint(event, latitude, longitude, precision, geoNote) {
    const lat = coordinate(latitude, 'lat');
    const lon = coordinate(longitude, 'lon');
    if (lat === undefined || lon === undefined) return;
    Object.assign(event, overviewPoint(lat, lon), {precision, geoNote, positionType: 'overview'});
  }

  function placeLevel(place, form) {
    const parts = place.split(',').map(p => p.trim());
    const levels = form.split(',').map(p => p.trim().toLowerCase());
    if (parts.length !== levels.length) return 'unknown';
    const level = levels[parts.findIndex(Boolean)];
    if (/^(street|road|avenue|lane|улица|проспект|переулок|набережная)$/u.test(level)) return 'street';
    if (/^(city|town|village|locality|settlement|город|посёлок|поселок|деревня|село|насел[её]нный пункт)$/u.test(level)) return 'locality';
    if (/^(region|province|state|county|область|край|губерния|район|регион)$/u.test(level)) return 'region';
    if (/^(country|nation|страна|государство)$/u.test(level)) return 'country';
    return 'unknown';
  }

  function fact(node, byId, defaultForm, attachments) {
    const negative = node.tag === 'NO';
    const type = negative ? content(node).trim().toUpperCase() : node.tag;
    const dateNode = first(node, 'DATE');
    const placeNode = first(node, 'PLAC');
    const mapNode = first(placeNode, 'MAP');
    const dateValue = content(dateNode);
    const datePhrase = field(dateNode, 'PHRASE');
    const place = content(placeNode);
    const label = field(node, 'TYPE');
    const payload = content(node);
    const flag = !attributes.has(type) && type !== 'EVEN' && /^Y$/i.test(payload.trim());
    const value = negative || flag ? '' : payload;
    const eventNotes = notes(node, byId);
    const references = citationReferences(node, byId, attachments);
    const sources = citationLines(references);
    const noteReferences = citedNotes(node, byId, attachments);
    const address = postalAddress(first(node, 'ADDR'));
    const assertion = negative ? 'negative' : (
      attributes.has(type) || ordinances.has(type) || dateValue.trim() || datePhrase.trim() || place.trim() || payload.trim()
    ) ? 'recorded' : 'uncertain';
    const event = {
      type, label, value, assertion, date: nonEmpty([dateValue, datePhrase]).join(' · '),
      dateValue, datePhrase, sortDate: field(node, 'SDATE'),
      place, mapPlace: mapLabel(place || address), address, precision: 'unknown',
      source: sources.join('\n'), sources, references, noteReferences, note: eventNotes.join('\n'), notes: eventNotes
    };
    if (type === 'ADOP' && !negative) {
      const link = first(node, 'FAMC');
      const family = byId.get(pointer(link));
      const who = field(link, 'ADOP').trim().toUpperCase();
      if (family?.tag === 'FAM' && ['HUSB', 'WIFE', 'BOTH'].includes(who)) {
        const slots = who === 'BOTH' ? ['HUSB','WIFE'] : [who];
        event.adoption = {familyId: family.id, role: who, parents: slots.map(tag => pointer(first(family, tag))).filter(Boolean)};
      }
    }
    const geoNotes = placeNode ? notes(placeNode, byId).join('\n') : '';
    if (geoNotes) event.geoNote = geoNotes;
    if (mapNode) {
      const level = placeLevel(place, field(placeNode, 'FORM') || defaultForm);
      const lat = coordinate(field(mapNode, 'LATI'), 'lat'), lon = coordinate(field(mapNode, 'LONG'), 'lon');
      // FORM declares what MAP represents. Preserve a cited street's own point only
      // when the place contains no lower-level house or apartment address.
      const normalizedPlace = place.split(',').map(s => s.trim()).filter(Boolean).join(', ');
      const streetPoint = level === 'street' && event.mapPlace === normalizedPlace && !first(node, 'ADDR')
        && calendarYears(dateValue) && sources.length && lat !== undefined && lon !== undefined;
      if (streetPoint) Object.assign(event, {lat, lon, precision:'street', positionType:'declared-street', geoSource:sources.join('\n')});
      else attachPoint(event, lat, lon, level === 'street' ? 'unknown' : level, geoNotes);
    }
    return event;
  }

  function eventsOf(node, accepted, id, byId, defaultForm, attachments) {
    return node.children.filter(item => accepted.has(item.tag) ||
      (item.tag === 'NO' && accepted.has(content(item).trim().toUpperCase()))).map((item, index) => {
      const event = fact(item, byId, defaultForm, attachments);
      const refs = [...event.references, ...event.noteReferences.flatMap(note => note.references)];
      return {...event, id: id + '/' + index, sourceIds: nonEmpty(refs.map(ref => ref.id)), media: attachments.inRecord(item)};
    });
  }

  function archivePath(path) {
    if (/^[a-z][a-z\d+.-]*:|^[\/\\]|[\\\x00-\x1f]/i.test(path)) return '';
    return path.split('/').some(part => !part || part === '.' || part === '..') ? '' : path;
  }

  function decodedFilePath(value) {
    if (/[?#]/.test(value)) return '';
    try { return archivePath(decodeURIComponent(value)); } catch { return ''; }
  }

  function attachmentReader(byId, modern) {
    const entries = new Map();
    function from(node) {
      const target = byId.get(pointer(node));
      const reference = target?.tag === 'OBJE' ? target : node;
      const media = children(reference, 'FILE').map(file => {
        const original = content(file);
        if (!original.trim()) return null;
        const relativePath = modern ? decodedFilePath(original) : archivePath(original);
        const title = field(file, 'TITL') || field(reference, 'TITL') || (relativePath || original).split(/[\\/]/).pop() || original;
        const form = (field(file, 'FORM') || field(reference, 'FORM')).split(';', 1)[0].trim().toLowerCase();
        const mime = imageMimes.has(form) ? form : form.includes('/') ? '' : imageMime(relativePath || original);
        const cacheKey = JSON.stringify([original, title, mime]);
        if (entries.has(cacheKey)) return entries.get(cacheKey);
        const item = {title, path: original, relativePath, mime, image: Boolean(mime)};
        entries.set(cacheKey, item);
        return item;
      });
      return media.filter(Boolean);
    }
    function inRecord(node) {
      const result = new Set();
      for (const child of node.children) {
        if (child.tag === 'OBJE') from(child).forEach(item => result.add(item));
        if (individualFacts.has(child.tag) || familyFacts.has(child.tag)) {
          for (const object of children(child, 'OBJE')) from(object).forEach(item => result.add(item));
        }
      }
      return [...result];
    }
    function portraits(person) {
      const result = [];
      for (const link of children(person, 'OBJE')) {
        const target = byId.get(pointer(link));
        const object = target?.tag === 'OBJE' ? target : link;
        const files = children(object, 'FILE').filter(file => content(file).trim());
        const primary = [link, object].some(node => ['_PRIM','_PRIMARY'].some(key => /^(Y|YES|1|TRUE)$/i.test(field(node, key))));
        const cropNode = first(link, 'CROP');
        const crop = {};
        if (cropNode) for (const key of ['TOP','LEFT','WIDTH','HEIGHT']) {
          const value = field(cropNode, key);
          if (/^\d+$/.test(value)) crop[key.toLowerCase()] = Number(value);
        }
        from(link).forEach((media, index) => {
          const form = first(files[index], 'FORM') || first(object, 'FORM');
          const medium = (field(form, 'MEDI') || field(form, 'TYPE') || field(object, 'MEDI')).trim().toLowerCase();
          if (!media.image || (medium && medium !== 'photo' && medium !== 'electronic')) return;
          const description = field(link, 'TITL') || media.title;
          const documentLabel = /^(?:(?:скан(?:-копия)?|копия|scan(?:ned copy)? of|copy of)[\s:._-]+)?(?:паспорт|свидетельств|диплом|метрическая книга|документ|выписка|certificate|document|passport|census|manuscript)/iu;
          if (medium !== 'photo' && [description, media.path.split(/[\\/]/).pop()].some(label => documentLabel.test(label))) return;
          result.push({media, crop: index === 0 && Object.keys(crop).length ? crop : null,
            title: description, rank: (primary ? 0 : 2) + (medium === 'photo' ? 0 : 1)});
        });
      }
      return result.sort((a, b) => a.rank - b.rank);
    }
    return {from, inRecord, portraits, all: () => [...entries.values()]};
  }

  function attachArchiveImages(media, files) {
    const blobs = new Map();
    for (const item of media) {
      const {relativePath, mime} = item;
      if (!relativePath || !mime || !Object.hasOwn(files, relativePath)) continue;
      const key = JSON.stringify([relativePath, mime]);
      if (!blobs.has(key)) blobs.set(key, new Blob([files[relativePath]], {type: mime}));
      item.blob = blobs.get(key);
    }
  }

  function prepareMedia(model) {
    const urls = new Map();
    function objectUrl(file) {
      if (!urls.has(file)) urls.set(file, URL.createObjectURL(file));
      return urls.get(file);
    }
    for (const item of model.media) if (item.blob) {
      item.url = objectUrl(item.blob);
      delete item.blob;
    }
    function attachMediaFiles(picked) {
      const byPath = new Map(), byFoldedPath = new Map(), byName = new Map();
      const referenceNames = new Map(), referencePaths = new Map();
      const normalize = path => String(path).replace(/\\/g, '/').normalize('NFC');
      const add = (map, key, value) => { if (!map.has(key)) map.set(key, new Set()); map.get(key).add(value); };
      const unique = values => values?.size === 1 ? values.values().next().value : undefined;
      const suffixes = path => path.split('/').filter(part => part && part !== '.' && part !== '..')
        .map((_, i, parts) => parts.slice(i).join('/'));
      const local = model.media.filter(m => m.image && !/^(?:https?:|data:|blob:|\/\/)/i.test(m.path));
      const pathsByMedia = new Map();
      for (const media of local) {
        const original = normalize(media.relativePath || media.path), paths = suffixes(original);
        const basename = paths.pop()?.toLowerCase();
        if (!basename) continue;
        pathsByMedia.set(media, {paths, basename});
        add(referenceNames, basename, original);
        for (const path of paths) add(referencePaths, path.toLowerCase(), path);
      }
      for (const file of picked) {
        if (file.size > maxText) continue;
        const paths = suffixes(normalize(file.webkitRelativePath || file.name));
        const basename = paths.pop()?.toLowerCase();
        if (!referenceNames.has(basename)) continue;
        for (const path of paths) {
          add(byPath, path, file);
          add(byFoldedPath, path.toLowerCase(), file);
        }
        add(byName, basename, file);
      }
      const resolved = new Map();
      for (const [media, {paths, basename}] of pathsByMedia) {
        if (media.url) continue;
        const folded = paths.map(path => path.toLowerCase());
        const found = paths.map(path => unique(byPath.get(path))).find(Boolean) ||
          folded.filter(path => referencePaths.get(path)?.size === 1).map(path => unique(byFoldedPath.get(path))).find(Boolean) ||
          (referenceNames.get(basename)?.size === 1 ? unique(byName.get(basename)) : undefined);
        if (!found) continue;
        if (!resolved.has(found)) {
          const mime = media.mime;
          const url = objectUrl(found.type === mime ? found : found.slice(0, found.size, mime));
          resolved.set(found, url);
        }
        media.url = resolved.get(found);
      }
      return resolved.size;
    }
    return Object.assign(model, {attachMediaFiles, dispose() {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    }});
  }

  function extractPerson(node, id, byId, attachments, defaultForm) {
    const nameForms = children(node, 'NAME').flatMap(original =>
      [original, ...original.children.filter(entry => ['TRAN', 'FONE', 'ROMN'].includes(entry.tag))].map(form => ({
        name: personName(form), type: field(form, 'TYPE'), language: field(form, 'LANG'),
        references: citationReferences(form, byId, attachments)
      })));
    const names = nonEmpty(nameForms.map(item => item.name));
    const references = citationReferences(node, byId, attachments);
    const noteReferences = citedNotes(node, byId, attachments);
    const events = eventsOf(node, individualFacts, id, byId, defaultForm, attachments);
    const birth = events.find(item => item.type === 'BIRT' && item.assertion === 'recorded' && item.date);
    const death = events.find(item => item.type === 'DEAT' && item.assertion === 'recorded' && item.date);
    const associations = children(node, 'ASSO').filter(link => byId.get(pointer(link))?.tag === 'INDI').map(link => {
      const role = first(link, 'ROLE');
      return {id: pointer(link), kind: field(role, 'PHRASE') || content(role) || field(link, 'RELA'), role: content(role), notes: notes(link, byId)};
    });
    return {
      id, name: names[0] || '', names, nameForms, sex: field(node, 'SEX'), birth: birth?.date || '', death: death?.date || '',
      parents: [], partners: [], children: [], associations, events, notes: notes(node, byId), noteReferences,
      sources: citationLines(references), references,
      sourceIds: nonEmpty([...references, ...nameForms.flatMap(form => form.references),
        ...noteReferences.flatMap(note => note.references)].map(ref => ref.id)),
      media: attachments.inRecord(node), portraits: attachments.portraits(node), raw: node.raw
    };
  }

  function connect(families, people, peopleNodes) {
    const familyById = new Map(families.map(family => [family.id, family]));
    function addRef(array, value) { if (!array.includes(value)) array.push(value); }
    function edge(array, link) {
      if (!array.some(item => item.id === link.id && item.kind === link.kind && item.status === link.status && item.familyId === link.familyId)) array.push(link);
    }
    const metadata = new Map();
    const adoption = new Map();
    for (const [id, node] of peopleNodes) {
      for (const entry of children(node, 'FAMS')) {
        const family = familyById.get(pointer(entry));
        if (family) addRef(family.partners, id);
      }
      const famc = new Map();
      for (const entry of children(node, 'FAMC')) {
        const family = familyById.get(pointer(entry));
        if (!family) continue;
        const pedigree = first(entry, 'PEDI');
        famc.set(family.id, {kind: (content(pedigree) || 'unspecified').toLowerCase(), phrase: field(pedigree, 'PHRASE'), status: field(entry, 'STAT').toLowerCase()});
        addRef(family.children, id);
      }
      const adopters = new Map();
      for (const event of people.get(id).events) {
        if (!event.adoption || event.assertion !== 'recorded') continue;
        const {familyId, parents} = event.adoption;
        if (!adopters.has(familyId)) adopters.set(familyId, new Set());
        for (const parent of parents) adopters.get(familyId).add(parent);
        const family = familyById.get(familyId);
        if (family) addRef(family.children, id);
      }
      metadata.set(id, famc);
      if (adopters.size) adoption.set(id, adopters);
    }
    for (const family of families) {
      family.partners = [...new Set(family.partners)].filter(id => people.has(id));
      family.children = [...new Set(family.children)].filter(id => people.has(id) && metadata.get(id)?.get(family.id)?.status !== 'disproven');
      family.childLinks = family.children.map(id => ({
        id, kind: adoption.get(id)?.get(family.id)?.size ? 'adopted' : 'unspecified',
        phrase: '', status: '', ...metadata.get(id)?.get(family.id)
      }));
      for (const partnerId of family.partners) {
        const partner = people.get(partnerId);
        for (const otherId of family.partners) {
          if (partnerId !== otherId) edge(partner.partners, {id: otherId, kind: 'family', familyId: family.id});
        }
        for (const {id: childId, ...detail} of family.childLinks) {
          if (childId === partnerId) continue;
          const adopters = adoption.get(childId)?.get(family.id);
          const relation = adopters?.has(partnerId) ? {...detail, kind:'adopted'} :
            adopters?.size && detail.kind === 'adopted' ? {...detail, kind:'unspecified', phrase:''} : detail;
          edge(partner.children, {id: childId, ...relation, familyId: family.id});
          edge(people.get(childId).parents, {id: partnerId, ...relation, familyId: family.id});
        }
        for (const event of family.events) partner.events.push({...event, familyId: family.id});
      }
    }
  }

  function calendarYears(date) {
    const yearOf = value => {
      const match = /^(?:(?:\d{1,2} )?(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{1,4})$/i.exec(value);
      return match ? Number(match[1]) : undefined;
    };
    const range = /^(?:BET (.+) AND (.+)|FROM (.+) TO (.+))$/i.exec(date);
    const firstYear = yearOf(range ? range[1] || range[3] : date);
    const lastYear = range ? yearOf(range[2] || range[4]) : firstYear;
    return firstYear > 0 && lastYear >= firstYear ? [firstYear, lastYear] : null;
  }

  function historicalStreet(row, event) {
    const level = row.precision_level || row.precision;
    if (!/^(street|улица)$/iu.test(typeof level === 'string' ? level.trim() : '')) return false;
    const historicalName = typeof row.historical_name === 'string' ? mapLabel(row.historical_name) : '';
    const from = row.valid_from ?? row.historical_year;
    const to = row.valid_to ?? row.historical_year;
    const validYear = value => (typeof value === 'string' || typeof value === 'number') && /^\d{1,4}$/.test(String(value));
    if (!validYear(from) || !validYear(to)) return false;
    const years = calendarYears(event.dateValue);
    if (!years || years[0] < Number(from) || years[1] > Number(to)) return false;
    const lat = coordinate(row.street_anchor?.lat, 'lat');
    const lon = coordinate(row.street_anchor?.lon, 'lon');
    if (!historicalName || !nonEmpty([row.source_locator, row.source_url]).length || lat === undefined || lon === undefined) return false;
    Object.assign(event, {lat, lon, mapPlace: historicalName, historicalName, historicalFrom: Number(from), historicalTo: Number(to),
      precision: 'street', positionType: 'street-anchor'});
    return true;
  }

  function registerPoints(registry, owners, ownerNodes, keyField) {
    if (!Array.isArray(registry)) return;
    const key = (id, tag, place, date = '') => JSON.stringify([id, tag, place, date]);
    const found = new Map();
    for (const row of registry) {
      if (!Array.isArray(row?.matched_event_places)) continue;
      const ordinary = coordinate(row.lat, 'lat') !== undefined && coordinate(row.lon, 'lon') !== undefined;
      const anchor = coordinate(row.street_anchor?.lat, 'lat') !== undefined && coordinate(row.street_anchor?.lon, 'lon') !== undefined;
      if (!ordinary && !anchor) continue;
      for (const link of row.matched_event_places) {
        if (!link || typeof link[keyField] !== 'string' || typeof link.tag !== 'string' || typeof link.place_as_written !== 'string') continue;
        const index = key(link[keyField], link.tag, link.place_as_written, typeof link.date_as_written === 'string' ? link.date_as_written : '');
        if (!found.has(index)) found.set(index, []);
        found.get(index).push(row);
      }
    }
    const refOwners = new Map();
    for (const [id, node] of ownerNodes) {
      for (const ref of nonEmpty([id, ...children(node, 'REFN').map(content)])) {
        refOwners.set(ref, refOwners.has(ref) && refOwners.get(ref) !== id ? null : id);
      }
    }
    for (const [id, node] of ownerNodes) {
      const refs = nonEmpty([id, ...children(node, 'REFN').map(content)]).filter(ref => refOwners.get(ref) === id);
      const events = owners.get(id).events;
      const counts = new Map();
      for (const event of events) {
        for (const date of new Set(['', event.dateValue])) {
          const eventKey = key(id, event.type, event.place, date);
          counts.set(eventKey, (counts.get(eventKey) || 0) + 1);
        }
      }
      for (const event of events) {
        if (!event.place) continue;
        let matches = [];
        for (const date of new Set([event.dateValue, ''])) {
          if (counts.get(key(id, event.type, event.place, date)) !== 1) continue;
          matches = [...new Set(refs.flatMap(ref => found.get(key(ref, event.type, event.place, date)) || []))];
          if (matches.length) break;
        }
        if (matches.length !== 1) continue;
        const row = matches[0];
        const description = typeof row.precision === 'string' ? row.precision : '';
        const confirmedStreet = historicalStreet(row, event);
        if (!confirmedStreet && event.positionType === 'declared-street') continue;
        event.geoSource = nonEmpty([row.source_locator, row.source_url]).join(' · ');
        event.geoSourceUrl = typeof row.source_url === 'string' && /^https?:\/\//i.test(row.source_url) ? row.source_url : '';
        event.geoNote = nonEmpty([description, row.certainty, row.limits]).join('\n');
        if (confirmedStreet || Number.isFinite(event.lat)) continue;
        const precision = /поселени|насел[её]нного пункта|города|пос[её]лка|уровня города|locality|settlement|city/iu.test(description) ? 'locality' : 'unknown';
        attachPoint(event, row.lat, row.lon, precision, event.geoNote);
      }
    }
  }

  function parseModel(text, options = {}) {
    const {records, byId, escaped} = recordsFrom(text);
    const header = records.find(record => record.tag === 'HEAD');
    const declaredVersion = field(first(header, 'GEDC'), 'VERS').trim();
    if (declaredVersion && !/^(?:5\.5(?:\.1)?|7\.\d+(?:\.\d+)?)(?:$|\s)/.test(declaredVersion)) throw problem('unsupportedVersion');
    const modern = declaredVersion.startsWith('7.');
    for (const node of escaped) node.decoded = node.value.replace(modern ? /^@@/ : /@@/g, '@');
    const defaultForm = field(first(header, 'PLAC'), 'FORM');
    const attachments = attachmentReader(byId, modern);
    const people = new Map();
    const peopleNodes = new Map();
    const families = [];
    const familyNodes = new Map();
    const sources = [];
    records.forEach((record, index) => {
      const id = record.id || ('record-' + index);
      if (record.tag === 'INDI') {
        people.set(id, extractPerson(record, id, byId, attachments, defaultForm));
        peopleNodes.set(id, record);
      } else if (record.tag === 'FAM') {
        const references = citationReferences(record, byId, attachments);
        const noteReferences = citedNotes(record, byId, attachments);
        families.push({
          id, partners: record.children.filter(item => item.tag === 'HUSB' || item.tag === 'WIFE').map(pointer),
          children: children(record, 'CHIL').map(pointer),
          events: eventsOf(record, familyFacts, id, byId, defaultForm, attachments),
          sourceIds: nonEmpty([...references, ...noteReferences.flatMap(note => note.references)].map(ref => ref.id)), references, noteReferences,
          notes: notes(record, byId), sources: citationLines(references), media: attachments.inRecord(record), raw: record.raw
        });
        familyNodes.set(id, record);
      } else if (record.tag === 'OBJE') {
        attachments.from(record);
      } else if (record.tag === 'SOUR') {
        const repositories = children(record, 'REPO').map(link => {
          const target = byId.get(pointer(link));
          return {name: target?.tag === 'REPO' ? field(target, 'NAME') : content(link),
            callNumbers: nonEmpty(children(link, 'CALN').map(content))};
        });
        sources.push({id, title: field(record, 'TITL') || field(record, 'ABBR'), author: field(record, 'AUTH'),
          publication: field(record, 'PUBL'), text: field(record, 'TEXT'), notes: notes(record, byId),
          repositories, media: attachments.inRecord(record), raw: record.raw});
      }
    });
    registerPoints(options.registry, people, peopleNodes, 'person_id');
    registerPoints(options.registry, new Map(families.map(family => [family.id, family])), familyNodes, 'family_id');
    connect(families, people, peopleNodes);
    const persons = [...people.values()];
    const inlineTitles = new Set();
    for (const owner of [...persons, ...families]) {
      for (const item of [owner, ...owner.events]) {
        for (const id of item.sourceIds) if (id.startsWith('inline:')) inlineTitles.add(id);
      }
    }
    const literalSources = [...inlineTitles].map(id => ({id, title: id.slice(7), notes: [], media: []}));
    const allMedia = attachments.all();
    if (options.files) attachArchiveImages(allMedia, options.files);
    return {
      persons, families, sources, literalSources, media: allMedia, familyCount: families.length, sourceCount: sources.length,
      mediaCount: new Set(allMedia.filter(item => item.image).map(item => item.path)).size,
      incomplete: records[0].tag !== 'HEAD' || records.at(-1).tag !== 'TRLR',
      version: declaredVersion, title: options.title || '', initialPersonId: (persons.find(person => person.name) || persons[0]).id,
      records: records.map(item => ({id: item.id, type: item.tag, raw: item.raw}))
    };
  }

  function parse(text, options) {
    return prepareMedia(parseModel(text, options));
  }

  // GEDCOM 5.5.1, Appendix C (plus common ANSEL punctuation and marks).
  const anselSpacing = {
    0xa1:'Ł',0xa2:'Ø',0xa3:'Đ',0xa4:'Þ',0xa5:'Æ',0xa6:'Œ',0xa7:'ʹ',0xa8:'·',0xa9:'♭',0xaa:'®',0xab:'±',0xac:'Ơ',0xad:'Ư',0xae:'ʼ',
    0xb0:'ʻ',0xb1:'ł',0xb2:'ø',0xb3:'đ',0xb4:'þ',0xb5:'æ',0xb6:'œ',0xb7:'ʺ',0xb8:'ı',0xb9:'£',0xba:'ð',0xbc:'ơ',0xbd:'ư',
    0xc0:'°',0xc1:'ℓ',0xc2:'℗',0xc3:'©',0xc4:'♯',0xc5:'¿',0xc6:'¡',0xcf:'ß'
  };
  const anselMarks = {
    0xe0:0x0309,0xe1:0x0300,0xe2:0x0301,0xe3:0x0302,0xe4:0x0303,0xe5:0x0304,0xe6:0x0306,0xe7:0x0307,
    0xe8:0x0308,0xe9:0x030c,0xea:0x030a,0xeb:0xfe20,0xec:0xfe21,0xed:0x0315,0xee:0x030b,0xef:0x0310,
    0xf0:0x0327,0xf1:0x0328,0xf2:0x0323,0xf3:0x0324,0xf4:0x0325,0xf5:0x0333,0xf6:0x0332,0xf7:0x0326,
    0xf8:0x031c,0xf9:0x032e,0xfa:0xfe22,0xfb:0xfe23,0xfe:0x0313
  };

  function decodeGed(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe || bytes[0] === 0x30 && bytes[1] === 0) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff || bytes[0] === 0 && bytes[1] === 0x30) return new TextDecoder('utf-16be').decode(bytes);
    const header = new TextDecoder('windows-1252').decode(bytes.subarray(0, 16384));
    const charset = /(?:^|[\r\n])1 CHAR ([^\s]+)/i.exec(header)?.[1]?.toUpperCase() || 'UTF-8';
    if (charset === 'ANSEL') {
      let text = '', accents = '';
      for (const byte of bytes) {
        if (anselMarks[byte]) { accents = String.fromCharCode(anselMarks[byte]) + accents; continue; }
        const char = byte < 0x80 ? String.fromCharCode(byte) : anselSpacing[byte];
        if (char === undefined) throw problem('encoding');
        text += char + accents;
        accents = '';
      }
      if (accents) throw problem('encoding');
      return text.normalize('NFC');
    }
    const legacy = /^(?:WINDOWS-|CP)(125[0-8])$/.exec(charset);
    const encoding = legacy ? 'windows-' + legacy[1] : 'utf-8';
    if (!legacy && !['UTF-8', 'UTF8', 'ASCII', 'UNICODE', 'ANSI'].includes(charset)) throw problem('encoding');
    try { return new TextDecoder(encoding, {fatal: true}).decode(bytes); } catch { throw problem('encoding'); }
  }

  function checkedZip(bytes) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const endOfFile = bytes.length - 22;
    const earliest = Math.max(0, endOfFile - 65535);
    let end = endOfFile;
    // Locate the directory record before invoking the ZIP library. The
    // comment can contain arbitrary bytes, so also check its length.
    for (; end >= earliest; end--) {
      if (data.getUint32(end, true) === 0x06054b50 && end + 22 + data.getUint16(end + 20, true) === bytes.length) break;
    }
    if (end < earliest || data.getUint16(end + 4, true) || data.getUint16(end + 6, true)) throw problem('archiveFormat');
    let count = data.getUint16(end + 10, true);
    let size = data.getUint32(end + 12, true);
    let offset = data.getUint32(end + 16, true);
    let directoryLimit = end;
    if (data.getUint16(end + 8, true) !== count) throw problem('archiveFormat');
    const locator = end - 20;
    if (locator >= 0 && data.getUint32(locator, true) === 0x07064b50) {
      const record = Number(data.getBigUint64(locator + 8, true));
      if (!Number.isSafeInteger(record) || record + 56 > locator || data.getUint32(record, true) !== 0x06064b50 ||
          data.getUint32(record + 16, true) || data.getUint32(record + 20, true) ||
          data.getUint32(locator + 4, true) || data.getUint32(locator + 16, true) !== 1) throw problem('archiveFormat');
      count = Number(data.getBigUint64(record + 32, true));
      if (data.getBigUint64(record + 24, true) !== data.getBigUint64(record + 32, true)) throw problem('archiveFormat');
      size = Number(data.getBigUint64(record + 40, true));
      offset = Number(data.getBigUint64(record + 48, true));
      directoryLimit = record;
    }
    if (count > maxEntries) throw problem('fileSize');
    const limit = offset + size;
    if (limit > directoryLimit || size < count * 46) throw problem('archiveFormat');
    for (let cursor = offset, i = 0; i < count; i++) {
      if (cursor + 46 > limit || data.getUint32(cursor, true) !== 0x02014b50) throw problem('archiveFormat');
      cursor += 46 + data.getUint16(cursor + 28, true) + data.getUint16(cursor + 30, true) + data.getUint16(cursor + 32, true);
      if (cursor > limit) throw problem('archiveFormat');
    }
    return bytes.subarray(0, end + 22);
  }

  function checkAbort(signal) {
    if (signal?.aborted) throw problem('importCancelled');
  }

  async function readModel(file, signal) {
    checkAbort(signal);
    if (file.size > maxArchive) throw problem('fileSize');
    const title = file.name || '';
    const prefix = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    checkAbort(signal);
    const zipped = /\.gdz$/i.test(title) || (prefix[0] === 0x50 && prefix[1] === 0x4b);
    if (!zipped && file.size > maxText) throw problem('fileSize');
    const bytes = new Uint8Array(await file.arrayBuffer());
    checkAbort(signal);
    if (!zipped) {
      return parseModel(decodeGed(bytes), {title});
    }
    if (!scope.fflate?.unzipSync) throw problem('archiveLibrary');
    const archive = checkedZip(bytes);
    let total = 0;
    function unpack(accept) {
      const sizes = new Map();
      let count = 0, files;
      try {
        files = scope.fflate.unzipSync(archive, {filter: entry => {
          if (++count > maxEntries) throw problem('fileSize');
          const name = entry.name;
          if (!accept(name)) return false;
          if (!Number.isSafeInteger(entry.size) || !Number.isSafeInteger(entry.originalSize) ||
              entry.size < 0 || entry.size > archive.length || entry.originalSize < 0 ||
              (entry.compression === 0 && entry.size !== entry.originalSize) || sizes.has(name)) throw problem('archiveFormat');
          total += entry.originalSize;
          if (total > maxArchive || entry.originalSize > maxText) throw problem('fileSize');
          sizes.set(name, entry.originalSize);
          return true;
        }});
      } catch (error) {
        if (error.code === 'fileSize') throw error;
        throw problem('archiveFormat');
      }
      for (const [name, size] of sizes) if (files[name]?.byteLength !== size) throw problem('archiveFormat');
      return files;
    }
    const isData = name => name === 'gedcom.ged' || name === 'place-register.json';
    const files = unpack(isData);
    if (!files['gedcom.ged']) throw problem('missingGedcom');
    let registry;
    if (files['place-register.json']) {
      try { registry = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(files['place-register.json'])); } catch { /* Optional project attachment. */ }
    }
    const model = parseModel(decodeGed(files['gedcom.ged']), {title, registry});
    const images = new Set(model.media.filter(item => item.image && item.relativePath && !isData(item.relativePath)).map(item => item.relativePath));
    if (images.size) attachArchiveImages(model.media, unpack(name => images.has(name)));
    return model;
  }

  function inWorker(file, signal) {
    return new Promise((resolve, reject) => {
      let worker;
      try { worker = new Worker('./gedcom-worker.js', {name: 'GEDCOM import'}); }
      catch { reject(problem('importUnavailable')); return; }
      const abort = () => finish('importCancelled');
      const timer = setTimeout(() => finish('importTimeout'), 60000);
      let finished = false;
      function finish(code, model) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.terminate();
        if (code) reject(problem(code));
        else resolve(model);
      }
      worker.onmessage = ({data}) => data?.model ? finish('', data.model) : finish(data?.error || 'invalidGedcom');
      worker.onerror = event => { event.preventDefault(); finish('importUnavailable'); };
      worker.onmessageerror = () => finish('importUnavailable');
      signal?.addEventListener('abort', abort, {once: true});
      try { worker.postMessage(file); }
      catch { finish('importUnavailable'); }
    });
  }

  async function readFile(file, {signal} = {}) {
    checkAbort(signal);
    if (file.size > maxArchive) throw problem('fileSize');
    const hosted = /^https?:$/.test(scope.location?.protocol);
    const model = await (hosted ? inWorker(file, signal) : readModel(file, signal));
    checkAbort(signal);
    return prepareMedia(model);
  }

  scope.AtlasGED = Object.freeze({readFile, readModel, parse, comparisonKey});
})();
