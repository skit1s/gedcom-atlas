(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const safe = val => String(val ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const preferenceKey='atlas-reading-v3';
  const defaults={lang:'ru',theme:'paper',font:'sans',size:100,leading:1.55,tracking:0,onlineMap:false};
  let pref={...defaults};
  try {
    const saved=localStorage.getItem(preferenceKey);
    const previous=saved?null:localStorage.getItem('atlas-reading-v2');
    const old=JSON.parse(saved||previous||localStorage.getItem('atlas-reading-v1')||'{}');
    if(['en','ru'].includes(old.lang))pref.lang=old.lang;
    if(['paper','light','dark','soft','contrast'].includes(old.theme))pref.theme=old.theme;
    // The older online default did not record consent.
    if(saved&&old.onlineMap===true)pref.onlineMap=true;
    // Version 1 applied the chosen font to headings only.
    if((saved||previous)&&['sans','script'].includes(old.font))pref.font=old.font;
    for(const [key,min,max] of [['size',100,200],['leading',1.45,2.25],['tracking',0,.15]])if(Number.isFinite(old[key]))pref[key]=Math.min(max,Math.max(min,old[key]));
  } catch { /* The viewer also works when preference storage is disabled. */ }
  const state={model:null,people:new Map(),sourceById:new Map(),peopleContext:new Map(),root:'',person:'',tab:'tree',mode:'branch',branchMode:'branch',depth:2,demo:false,fileName:'',
    query:'',peopleLimit:36,records:[],eventKeys:new Map(),mapKey:'',mapSheet:'',mapLimit:40,mapReturnList:false,archiveType:'all',railSmall:false,mapView:null,materialLinks:null,archiveLimit:32,attachedCount:null,
    treeIndex:null,treePosition:null,treeQuery:'',treeMatch:'',treeSelection:'',nameIndex:new Map(),privacyOpen:false,mapGroup:null,mapGroupLimit:40,importError:''};
  const t=(ru,en)=>pref.lang==='ru'?ru:en;
  const ic=(name,classes='ui-icon')=>`<canvas aria-hidden="true" class="${classes}" data-icon="${name}"></canvas>`;
  const act=(key,value='')=>`data-action="${key}" data-value="${safe(value)}"`;
  const pressed=val=>`aria-pressed="${Boolean(val)}"`;
  const unknown=()=>t('Имя не записано','Name not recorded');
  const name=p=>p?.name||unknown();
  const byId=id=>state.people.get(id);
  const viewingTree=()=>Boolean(state.root)||state.mode==='all';
  const tagKeys={
    BIRT:['Рождение','Birth'],DEAT:['Смерть','Death'],BURI:['Погребение','Burial'],RESI:['Проживание','Residence'],MARR:['Брак','Marriage'],
    DIV:['Развод','Divorce'],OCCU:['Занятие','Occupation'],EDUC:['Образование','Education'],EVEN:['Событие','Event'],FACT:['Сведения','Fact'],
    CHR:['Крещение','Christening'],BAPM:['Крещение','Baptism'],ADOP:['Усыновление','Adoption'],EMIG:['Эмиграция','Emigration'],
    IMMI:['Иммиграция','Immigration'],CENS:['Перепись','Census'],GRAD:['Выпуск','Graduation'],BAPL:['Крещение','Baptism'],
    CREM:['Кремация','Cremation'],NATU:['Натурализация','Naturalization'],RELI:['Вероисповедание','Religion'],TITL:['Титул','Title'],
    ENGA:['Помолвка','Engagement'],BARM:['Бар-мицва','Bar mitzvah'],ORDN:['Рукоположение','Ordination'],RETI:['Выход на пенсию','Retirement'],
    BASM:['Бат-мицва','Bat mitzvah'],BLES:['Благословение','Blessing'],CHRA:['Крещение взрослого','Adult christening'],
    CONF:['Конфирмация','Confirmation'],FCOM:['Первое причастие','First communion'],PROB:['Утверждение завещания','Probate'],
    WILL:['Завещание','Will'],CAST:['Сословие или каста','Caste'],DSCR:['Внешность','Physical description'],
    IDNO:['Удостоверение личности','Identification number'],NATI:['Национальность','Nationality'],NCHI:['Число детей','Number of children'],
    NMR:['Число браков','Number of marriages'],PROP:['Имущество','Property'],SSN:['Номер социального страхования','Social security number'],
    CONL:['Конфирмация в Церкви СПД','LDS confirmation'],ENDL:['Облечение в Церкви СПД','LDS endowment'],INIL:['Посвящение в Церкви СПД','LDS initiation'],
    SLGC:['Запечатывание к родителям','Sealing to parents'],SLGS:['Запечатывание супругов','Sealing to spouse'],
    ANUL:['Аннулирование брака','Annulment'],DIVF:['Подача заявления о разводе','Divorce filing'],
    MARB:['Оглашение о браке','Marriage banns'],MARC:['Брачный договор','Marriage contract'],
    MARL:['Разрешение на брак','Marriage license'],MARS:['Брачное имущественное соглашение','Marriage settlement']
  };
  const tag=(e)=>e.label||(tagKeys[e.type]?t(...tagKeys[e.type]):e.type);
  const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
  const date=s=>{
    if(!s)return '';
    const words='янв. фев. мар. апр. мая июня июля авг. сент. окт. нояб. дек.'.split(' ');
    const qualifiers={ABT:t('ок.','c.'),AFT:t('после','after'),BEF:t('до','before'),FROM:t('с','from'),TO:t('по','to'),
      BET:t('между','between'),AND:t('и','and'),EST:t('оценочно','estimated'),CAL:t('расчётно','calculated'),
      INT:t('толкование','interpreted as'),BCE:t('до н. э.','BCE'),BC:t('до н. э.','BC')};
    const calendars={GREGORIAN:t('григорианский календарь','Gregorian calendar'),JULIAN:t('юлианский календарь','Julian calendar'),
      HEBREW:t('еврейский календарь','Hebrew calendar'),FRENCH_R:t('французский республиканский календарь','French Republican calendar'),
      ROMAN:t('римский календарь','Roman calendar'),UNKNOWN:t('календарь не указан','calendar unspecified')};
    const [notation,...phrases]=String(s).split(' · ');
    const legacy=notation.replace(/@#D(GREGORIAN|JULIAN|HEBREW|FRENCH R|ROMAN|UNKNOWN)@/gi,(_,value)=>value.toUpperCase().replace(' ','_'));
    const formatted=legacy.replace(/\([^)]*\)|\b[A-Z][A-Z_]+\b/g,token=>{
      if(token.startsWith('('))return token;
      if(Object.hasOwn(calendars,token))return '('+calendars[token]+')';
      if(Object.hasOwn(qualifiers,token))return qualifiers[token];
      return pref.lang==='ru'&&months.includes(token)?words[months.indexOf(token)]:token;
    });
    return [formatted,...phrases].join(' · ');
  };
  function years(p,full=false) {
    const short=s=>s && ((!full&&/^\d{1,2} [A-Z]{3} (\d{3,4})$/.exec(s)?.[1])||date(s));
    if(p.birth&&p.death)return short(p.birth)+' – '+short(p.death);
    if(p.birth)return t('р. ','b. ')+short(p.birth);
    if(p.death)return t('ум. ','d. ')+short(p.death);
    return '';
  }
  function theme() {
    const root=document.documentElement;root.lang=pref.lang;root.dataset.theme=pref.theme;root.dataset.font=pref.font;
    root.dataset.large=String(pref.size>=150);root.style.fontSize=pref.size+'%';
    root.style.setProperty('--body-leading',String(pref.leading));root.style.setProperty('--tracking',pref.tracking+'em');
    try{localStorage.setItem(preferenceKey,JSON.stringify(pref));}catch{}
  }
  function header(){
    $('skip').textContent=t('К содержимому','Skip to content');document.title=t('Просмотр древа GEDCOM','GEDCOM family tree viewer');
    $('error').querySelector('button').setAttribute('aria-label',t('Закрыть сообщение','Dismiss message'));
    updateImportError();
    const opened=Boolean(state.model);
    $('header').innerHTML=`${opened?`<div class="opened-file">${ic('file')}<div><h1>${safe(state.demo?t('Учебное древо','Example tree'):state.fileName)}</h1><small>${state.demo?t('Вымышленные люди','Fictional people')+' · ':''}${t('Люди','People')} · ${state.people.size}</small></div><button class="icon-btn understated" ${act('open')} title="${t('Открыть другой файл','Open another file')}" aria-label="${t('Открыть другой файл','Open another file')}">${ic('upload')}</button><button class="icon-btn understated" ${act('home')} title="${t('Закрыть файл','Close file')}" aria-label="${t('Закрыть файл','Close file')}">${ic('close')}</button></div>`:''}
    <div class="head-actions"><div class="lang" role="group" aria-label="${t('Язык интерфейса','Interface language')}"><button lang="ru" aria-label="RU — Русский" ${act('lang','ru')} ${pressed(pref.lang==='ru')}>RU</button><button lang="en" aria-label="EN — English" ${act('lang','en')} ${pressed(pref.lang==='en')}>EN</button></div>
    <button class="settings-btn" ${act('settings')} aria-label="${t('Настройки чтения','Reading settings')}">${ic('settings')}<span class="settings-word">${t('Настройки чтения','Reading settings')}</span></button></div>`;
  }
  function onlineMapControl(descriptionId){
    return `<label class="privacy-toggle"><input type="checkbox" data-online-map aria-describedby="${descriptionId}" ${pref.onlineMap?'checked':''}>
      <span>${t('Подгружать подробную карту из сети','Load map details from the internet')}</span></label>
      <p class="caption" id="${descriptionId}">${t('OpenFreeMap получит номера тайлов видимой области.',
        'OpenFreeMap will receive the tile coordinates for the area you view.')}</p>`;
  }
  function privacyNote(){
    return `<details class="privacy" id="privacy-note" ${state.privacyOpen?'open':''}>
      <summary>${ic('lock')}<span>${t('Какие данные передаются','What data is sent')}</span>${ic('down','ui-icon privacy-arrow')}</summary>
      <div class="privacy-body">
        <p>${t('Файл и фотографии остаются в браузере. Приложение запоминает только настройки.',
          'Your file and photos stay in the browser. The application remembers only preferences.')}</p>
        <div class="privacy-map-option">
          ${onlineMapControl('privacy-map-description')}
        </div>
        <dl>
          <div><dt>GitHub Pages</dt><dd>${t('При посещении опубликованного сайта GitHub регистрирует IP-адрес.',
            'GitHub logs your IP address when you visit the hosted site.')}</dd></div>
           <div><dt>OpenFreeMap</dt><dd>${t('После включения сетевой подгрузки провайдер видит IP-адрес и запрошенную область. Семейные записи остаются в браузере.',
             'When online map loading is enabled, the provider can see your IP address and the requested area. Family records stay in your browser.')}</dd></div>
          <div><dt>${t('Внешние ссылки','External links')}</dt><dd>${t('Google и Яндекс Карты получают координаты метки, когда вы переходите по ссылке.',
            'Google Maps and Yandex Maps receive the marker coordinates when you follow a link.')}</dd></div>
        </dl>
        <p class="privacy-terms caption">${t('Сайт предоставляется «как есть». За его использование и результаты отвечает пользователь.',
          'The site is provided as is. You are responsible for its use and for how you use the results.')}</p>
      </div>
    </details>`;
  }
  function cover(){
    return `<section class="cover drop-zone" aria-labelledby="open-title">
    <h1 id="open-title">${t('Открыть семейное древо','Open a family tree')}</h1>
    <p class="lead">${t('Имена, родственные связи и события берутся из вашего файла GEDCOM.','Names, relationships and events come from the GEDCOM file you choose.')}</p>
    <div class="actions"><button class="primary" ${act('open')}>${t('Выбрать файл','Choose file')}</button>
    <button class="outlined" ${act('demo')}>${t('Открыть пример древа','Open an example tree')}</button></div>
    <p class="file-hint">${t('Файл .ged или .gdz можно перетащить в это окно.','You can also drag a .ged or .gdz file into this window.')}</p>
    <div class="file-links">
      <a href="./docs/GEDCOM.${pref.lang}.md" download aria-label="${t('Скачать руководство по GEDCOM','Download the GEDCOM guide')}">${t('Руководство по GEDCOM','GEDCOM guide')}</a>
      <a href="./examples/example.ged" download aria-label="${t('Скачать пример .ged','Download example .ged')}">${t('Пример .ged','Example .ged')}</a>
    </div>
    ${privacyNote()}</section>`;
  }
  function toolbar(){
    if(!viewingTree())return '';
    const tabs=[['tree','tree',t('Древо','Tree')],['people','people',t('Люди','People')],['map','globe',t('Карта','Map')],['archive','book',t('Материалы','Materials')]];
    const toggle=t(state.railSmall?'Развернуть меню':'Свернуть меню',state.railSmall?'Expand menu':'Collapse menu');
    return `<nav class="tabs" aria-label="${t('Разделы древа','Tree sections')}"><button class="rail-toggle" ${act('toggle-rail')} title="${toggle}" aria-label="${toggle}" aria-expanded="${!state.railSmall}">${ic('panel')}<span>${t('Свернуть','Collapse')}</span></button>
    ${tabs.map(([key,i,title])=>`<button ${act('tab',key)} aria-label="${title}" title="${title}" ${key===state.tab?'aria-current="page"':''}>${ic(i)}<span>${title}</span></button>`).join('')}</nav>`;
  }
  function edgeLabel(edge) {
    const kind=(edge.kind||'').toLowerCase();
    const kinds={adopted:t('усыновление','adoptive'),foster:t('воспитание','foster'),birth:t('семья при рождении','family at birth'),sealing:t('запечатывание','sealing'),other:t('другая связь','other')};
    const status={challenged:t('оспаривается','challenged'),disproven:t('опровергнуто','disproven'),proven:t('подтверждено','proven')};
    return [edge.phrase||kinds[kind]||'',status[(edge.status||'').toLowerCase()]||''].filter(Boolean).join(' · ');
  }
  const relNames=()=>({anchor:t('Начало ветви','Starting person'),parents:t('Родитель','Parent'),partners:t('Партнёр','Partner'),children:t('Ребёнок','Child'),
    siblings:t('Брат или сестра','Sibling'),sharedFather:t('Общий отец','Shared father'),sharedMother:t('Общая мать','Shared mother'),
    sharedParent:t('Общий родитель','Shared parent'),
    ancestor:t('Предок','Ancestor'),descendant:t('Потомок','Descendant')});
  function treeNode(item, labels) {
    const person = byId(item.id);
    const wrapper = `data-person-id="${safe(person.id)}" data-occurrence="${item.key}"`;
    const caption = years(person);
    const isRoot = person.id === state.root;
    const pedigree = item.kind === 'birth' && !item.status && !item.phrase ? '' : edgeLabel(item);
    const relation = [labels[isRoot ? 'anchor' : item.role], pedigree].filter(Boolean).join(' · ');
    const hasPortrait = portraitCandidates(person).length > 0;
    return `<div class="chart-person${hasPortrait ? ' with-portrait' : ''}" ${wrapper}>
      <button type="button" class="person-node${isRoot ? ' anchor' : ''}" ${act('tree-person',person.id)} data-node="${safe(person.id)}" data-relation="${safe(relation)}" aria-controls="person-card">
        ${relation ? `<span class="relationship">${isRoot ? ic('anchor') : ''}${safe(relation)}</span>` : ''}
        <strong>${safe(name(person))}</strong>${caption ? `<span class="dates">${safe(caption)}</span>` : ''}
        <span class="sr tree-matched">${t('Совпадение поиска','Search match')}</span>
        <span class="sr tree-related">${t('Родитель или ребёнок выбранного человека','Parent or child of the selected person')}</span>
      </button>
      ${hasPortrait ? `<button class="node-photo" ${act('tree-photo',person.id)} type="button" aria-haspopup="dialog" aria-controls="tree-photo-dialog" aria-label="${safe(t('Открыть фото: ','View photo: ') + name(person))}">
        <span class="portrait-window"></span></button>` : ''}
    </div>`;
  }
  function panControls(area){
    const label=area==='map'?t('Переместить карту','Pan map'):t('Переместить древо','Pan tree');
    const directions=[['left','Влево','Left'],['up','Вверх','Up'],['down','Вниз','Down'],['right','Вправо','Right']];
    return `<details class="pan-controls"><summary class="icon-btn" aria-label="${label}" title="${label}">${ic('pan')}</summary>
      <div class="pan-pad" role="group" aria-label="${label}">
        ${directions.map(([dir,ru,en])=>`<button class="icon-btn" type="button" ${act(area+'-pan',dir)} aria-label="${t(ru,en)}" title="${t(ru,en)}">${ic(dir==='up'?'down':dir)}</button>`).join('')}
      </div></details>`;
  }
  function treeChart(plan) {
    const labels = relNames();
    const separated = plan.branches.length > 1 || plan.unlinked.length > 0;
    function component(part) {
      const title = separated ? `<h3 class="branch-label">${t('Ветвь','Branch')} · ${safe(name(byId(part.start)))}</h3>` : '';
      const units = part.units.map(({key, cards: [card]}) =>
        `<div class="family-unit" data-unit="${key}">${treeNode(card, labels)}</div>`).join('');
      return `<section class="chart-branch" data-chart-branch="${safe(part.start)}">${title}${units}</section>`;
    }
    const unlinkedColumns = Math.min(plan.branches.length ? 4 : 5, plan.unlinked.length);
    const unlinked = plan.unlinked.length ? `<section class="chart-unlinked">
      <h3 class="branch-label">${t('Люди без семейных связей','People without recorded family links')}</h3>
      <div class="unlinked-grid" data-columns="${unlinkedColumns}">${plan.unlinked.map(item => treeNode(item, labels)).join('')}</div>
    </section>` : '';
    return `<div class="family-chart" id="family-chart"${plan.mode === 'family' ? ' data-close-family' : ''}>${plan.branches.map(component).join('')}${unlinked}</div>`;
  }
  function treeControl(action, icon, label, value = '') {
    return `<button class="icon-btn" ${act(action,value)} title="${label}" aria-label="${label}" type="button">${ic(icon)}</button>`;
  }
  function tree(plan) {
    const modes = [
      ['branch', t('Все поколения','All generations')], ['family', t('Ближайшая семья','Close relatives')],
      ['up', t('Предки','Ancestors')], ['down', t('Потомки','Descendants')]
    ];
    const all = state.mode === 'all';
    const limited = state.mode === 'up' || state.mode === 'down';
    return `<section class="panel tree-sheet" aria-labelledby="tree-title">
      <header class="tree-toolbar">
        <div class="tree-heading">
          <h2 class="section-title" id="tree-title" tabindex="-1">${t('Семейное древо','Family tree')}</h2>
          <button class="outlined change-root" ${act('choose-start')}>${ic('anchor')}${state.root ? t('Сменить начало','Change starting person') : t('Выбрать начало','Choose starting person')}</button>
          <div class="tree-scope" role="group" aria-label="${t('Какие ветви показать','Which branches to show')}">
            <button class="choice" ${act('tree-scope','all')} ${pressed(all)}>${t('Все ветви','All branches')}</button>
            <button class="choice" ${act('tree-scope','branch')} ${pressed(!all)}>${t('Ветвь человека','Selected person’s branch')}</button>
          </div>
        </div>
        <div class="tree-search-bar">
          <div class="tree-search-box">
            <label class="sr" for="tree-search">${t('Поиск человека в древе','Find a person in the tree')}</label>
            ${ic('search')}<input type="search" id="tree-search" value="${safe(state.treeQuery)}" placeholder="${t('Имя или фамилия','First or last name')}" autocomplete="off">
            <button class="icon-btn understated" ${act('tree-clear')} aria-label="${t('Очистить поиск','Clear search')}" hidden>${ic('close')}</button>
          </div>
          ${all ? '' : `<div class="tree-mode-controls">
            <label class="sr" for="mode">${t('Поколения в выбранной ветви','Generations in the selected branch')}</label>
            <span class="tree-select"><select id="mode">${modes.map(([key,label]) => `<option value="${key}"${state.mode === key ? ' selected' : ''}>${label}</option>`).join('')}</select>${ic('down','ui-icon tree-select-arrow')}</span>
            ${limited ? `<label class="tree-depth"><span>${t('Поколений','Generations')}</span>
              <span class="tree-select"><select id="depth">${[1,2,3,4].map(value => `<option${value === state.depth ? ' selected' : ''}>${value}</option>`).join('')}</select>${ic('down','ui-icon tree-select-arrow')}</span></label>` : ''}
          </div>`}
          <div class="tree-search-meta">
            <p class="caption" id="tree-search-status" role="status"></p>
            <div id="tree-match-buttons" hidden>${treeControl('tree-match','left',t('Предыдущее совпадение','Previous match'),'-1')}${treeControl('tree-match','right',t('Следующее совпадение','Next match'),'1')}</div>
            <button class="plain" ${act('show-entire')} id="tree-show-entire" hidden>${t('Все совпадения на схеме','Show all matches on the diagram')}</button>
          </div>
        </div>
      </header>
      <div class="tree-board">
        <div class="tree-viewport" id="tree-viewport" role="region" tabindex="0" aria-label="${t('Область семейного древа','Family tree diagram')}" aria-describedby="tree-activation tree-gestures">
          <canvas aria-hidden="true" class="wires"></canvas>${treeChart(plan)}
        </div>
        <div class="tree-footer">
          <p id="tree-gestures" class="sr">${t(
            'Перетаскивайте схему. Масштаб меняется колёсиком, щипком или кнопками. С клавиатуры используйте стрелки, плюс, минус и 0, чтобы вписать древо. Escape снимает выделение.',
            'Drag the diagram. Zoom with the wheel, a pinch, or the buttons. Use the arrow keys, plus, minus, or 0 to fit the tree. Escape clears the selection.'
          )}</p>
          <div class="tree-help">
            <p id="tree-activation" class="caption">${t('Нажатие выделяет ближайшие связи, повторное открывает карточку.',
              'Select a person to highlight links, then select again to open the card.')}</p>
            <span class="tree-hint caption" aria-hidden="true">
              <span class="mouse-hint">${t('Тяните схему · колесо меняет масштаб','Drag to move · scroll to zoom')}</span>
              <span class="touch-hint">${t('Тяните схему · щипок меняет масштаб','Drag to move · pinch to zoom')}</span>
            </span>
          </div>
          <div class="tree-tools" role="group" aria-label="${t('Масштаб и положение древа','Tree zoom and position')}">
            ${treeControl('tree-home','anchor',t('К началу древа','Go to starting person'))}
            ${panControls('tree')}
            <button class="outlined fit-tree" ${act('tree-fit')} aria-label="${t('Вписать древо в окно','Fit the tree to the view')}" title="${t('Вписать древо в окно','Fit the tree to the view')}">${ic('fit')}<span>${t('Вписать','Fit')}</span></button>
            ${treeControl('tree-zoom','minus',t('Уменьшить древо','Zoom out tree'),'-1')}
            <output id="tree-scale" aria-live="off">100%</output>
            ${treeControl('tree-zoom','plus',t('Увеличить древо','Zoom in tree'),'1')}
          </div>
        </div>
      </div>
    </section>`;
  }
  function relationButtons(p) {
    const groups=[['parents',t('Родители','Parents')],['partners',t('Партнёры','Partners')],['children',t('Дети','Children')],['associations',t('Другие связи','Other associations')]];
    const roles={CHIL:t('ребёнок','child'),CLERGY:t('священнослужитель','clergy'),FATH:t('отец','father'),
      FRIEND:t('друг','friend'),GODP:t('крёстный родитель','godparent'),HUSB:t('супруг','husband'),MOTH:t('мать','mother'),
      MULTIPLE:t('несколько ролей','multiple roles'),NGHBR:t('сосед','neighbour'),OFFICIATOR:t('проводил церемонию','officiator'),
      PARENT:t('родитель','parent'),SPOU:t('супруг или супруга','spouse'),WIFE:t('супруга','wife'),WITN:t('свидетель','witness'),
      OTHER:t('иная роль','other role'),UNKNOWN:t('роль не указана','role unspecified')};
    return groups.map(([key,label])=>{
      const links=new Map();
      for(const edge of p[key]||[]){
        if(!byId(edge.id))continue;
        if(!links.has(edge.id))links.set(edge.id,new Set());
        const detail=key==='associations'?Object.hasOwn(roles,edge.kind)?roles[edge.kind]:edge.kind:edgeLabel(edge);
        if(detail)links.get(edge.id).add(detail);
      }
      if(!links.size)return '';
      const buttons=[...links].map(([id,details])=>`<button class="plain person-link" ${act('person',id)}>${safe(personLinkLabel(byId(id)))}${details.size?' ('+safe([...details].join(', '))+')':''}</button>`);
      return `<div><strong>${label}</strong><div class="choices">${buttons.join('')}</div></div>`;
    }).join('');
  }
  function photoUrl(media){return media.url?.startsWith('blob:')||state.demo&&media.url==='./assets/example-bindery.webp'?media.url:'';}
  function photo(media){
    return `<figure>${photoUrl(media)?`<img src="${safe(media.url)}" loading="lazy" alt="${safe(media.title)}">`:''}<figcaption>${safe(media.title||media.path||t('Вложение','Attachment'))}</figcaption></figure>`;
  }
  const portraitCandidates = person => person.portraits.filter(item => photoUrl(item.media));
  function loadPortrait(person, frame, {decorative = false, useCrop = true, onLoad, onError} = {}) {
    const candidates = portraitCandidates(person);
    const cropArea = document.createElement('span');
    frame.replaceChildren(cropArea);
    function tryImage(index) {
      const item=candidates[index];
      if(!item){onError?.();return;}
      const img=new Image();
      img.alt=decorative?'':t('Фотография из карточки ','Photo linked to ')+name(person);
      img.decoding='async';
      img.draggable=false;
      if(item.title)img.title=item.title;
      img.onload=()=>{
        if(!frame.isConnected)return;
        const crop=item.crop;
        if(crop && useCrop){
          const iw=img.naturalWidth, ih=img.naturalHeight, x=crop.left??0, y=crop.top??0;
          const w=Math.min(crop.width??iw-x,iw-x), h=Math.min(crop.height??ih-y,ih-y);
          if(w>0&&h>0){
            cropArea.style.width=100*Math.min(1,w/h)+'%';
            cropArea.style.height=100*Math.min(1,h/w)+'%';
            Object.assign(img.style,{position:'absolute',width:100*iw/w+'%',height:100*ih/h+'%',
              left:-100*x/w+'%',top:-100*y/h+'%',maxWidth:'none'});
          }
        }
        cropArea.replaceChildren(img);
        onLoad?.(item);
      };
      img.onerror=()=>{if(frame.isConnected)tryImage(index+1);};
      img.src=photoUrl(item.media);
    }
    tryImage(0);
  }
  function setPortrait(person, heading) {
    if (!portraitCandidates(person).length) return;
    const frame = document.createElement('div');
    frame.className = 'person-portrait portrait-window';
    heading.prepend(frame);
    loadPortrait(person, frame, {onError: () => frame.remove()});
  }
  function loadNodePortrait(button) {
    const person = byId(button.dataset.value);
    if (!person || !button.isConnected) return;
    loadPortrait(person, button.querySelector('.portrait-window'), {
      decorative: true,
      onLoad: () => {button.dataset.ready = 'true';},
      onError: () => {
        button.closest('.chart-person').classList.remove('with-portrait');
        button.remove();
      }
    });
  }
  let photoOpener;
  function showTreePhoto(id, opener) {
    const person = byId(id);
    if (!person) return;
    const dialog = $('tree-photo-dialog');
    photoOpener = opener;
    dialog.innerHTML = `<header class="person-card-head">
      <h2 id="tree-photo-title">${safe(name(person))}</h2>
      ${treeControl('close-tree-photo','close',t('Закрыть фотографию','Close photo'))}</header>
      <figure class="tree-photo-figure"><div class="portrait-window"></div>
      <figcaption class="caption" hidden></figcaption></figure>`;
    dialog.showModal();
    loadPortrait(person, dialog.querySelector('.portrait-window'), {
      useCrop: false,
      onLoad: item => {
        const caption = dialog.querySelector('figcaption');
        caption.textContent = item.title;
        caption.hidden = !item.title;
      },
      onError: () => {dialog.querySelector('figure').textContent = t('Не удалось открыть фотографию.','Could not open the photo.');}
    });
    window.AtlasDraw.icons(dialog);
    dialog.querySelector('button').focus({preventScroll:true});
  }
  function dismissTreePhoto(restoreFocus = true) {
    const dialog = $('tree-photo-dialog');
    if (!dialog.open) return;
    const opener = photoOpener;
    photoOpener = null;
    dialog.close();
    dialog.replaceChildren();
    if (restoreFocus && opener?.isConnected) opener.focus({preventScroll:true});
  }
  const {comparisonKey}=window.AtlasGED;
  const recordText=value=>`<p class="record-text">${safe(value)}</p>`;
  function sourceContents(source){
    const fields=[[t('Автор','Author'),source.author],[t('Публикация','Publication'),source.publication],
      ...(source.repositories||[]).flatMap(repo=>[[t('Архив или собрание','Repository'),repo.name],
        ...repo.callNumbers.map(number=>[t('Шифр хранения','Call number'),number])])].filter(([,value])=>value);
    return (fields.length?'<dl class="source-fields">'+fields.map(([label,value])=>`<dt>${label}</dt><dd>${safe(value)}</dd>`).join('')+'</dl>':'')+
      [source.text,...source.notes].filter(Boolean).map(recordText).join('')+source.media.map(photo).join('');
  }
  function citationView(ref){
    const source=state.sourceById.get(ref.id);
    const title=ref.title||(ref.missing?t('Запись источника не найдена','Source record not found'):t('Источник без названия','Untitled source'));
    const titleHtml=`<strong class="citation-title">${safe(title)}</strong>`;
    const quotes=ref.texts.map(v=>`<blockquote class="record-text">${safe(v)}</blockquote>`).join('');
    const notes=ref.notes.map(recordText).join('');
    const images=ref.media.map(photo).join('');
    // A shared source can be a whole database. Its notes are not event-specific quotations.
    const overview=source?.text || (source && source.notes.length<=12 && source.notes.find(v=>!/^(?:Локатор\s*[:·]|SHA[- ]?\d|https?:|[A-Za-z]:[\\/])/iu.test(v)));
    const presented=new Set([...ref.texts,...ref.notes]);
    let description='';
    if(overview&&!presented.has(overview)){
      const preview=overview.length>420?overview.slice(0,420).replace(/\s+\S*$/u,'')+'…':overview;
      presented.add(preview);
      description=`<div class="source-overview"><small>${source.text?t('Текст источника','Source text'):t('Об источнике','About the source')}</small>${recordText(preview)}</div>`;
    }
    const noQuote=!ref.missing&&!quotes&&!notes&&!images&&!description?recordText(t('В этой ссылке выписка из источника не приведена.','No excerpt accompanies this citation.')):'';
    const sourceRecord=source&&(source.author||source.publication||source.media.length||source.repositories?.some(repo=>repo.name||repo.callNumbers.length)||
      (source.text&&!presented.has(source.text))||source.notes.some(value=>!presented.has(value)))?
      `<details class="source-full" data-source="${safe(ref.id)}"><summary>${t('Открыть запись источника','Open source record')}</summary><div class="source-content"></div></details>`:'';
    const quality=[
      t('Ненадёжные сведения','Unreliable evidence'),t('Сомнительные сведения','Questionable evidence'),
      t('Вторичный источник','Secondary evidence'),t('Прямые сведения из первичного источника','Direct evidence from a primary source')
    ];
    const fields=[[t('Место в источнике','Location in source'),ref.page],[t('Дата записи','Date recorded'),date(ref.recorded)],
      [t('Оценка в файле','Quality recorded in file'),/^[0-3]$/.test(ref.quality)?quality[Number(ref.quality)]:null]].filter(([,value])=>value);
    const metadata=fields.length?`<details class="citation-meta"><summary>${t('Реквизиты ссылки','Citation details')}</summary><dl>${fields.map(([label,value])=>`<dt>${label}</dt><dd>${safe(value)}</dd>`).join('')}</dl></details>`:'';
    return `<div class="citation">${titleHtml}${quotes}${notes}${images}${description}${noQuote}${sourceRecord}${metadata}</div>`;
  }
  function sourceList(refs){
    return refs.length?`<details class="event-sources"><summary>${t('Источники','Sources')} · ${refs.length}</summary>${refs.map(citationView).join('')}</details>`:'';
  }
  function noteList(notes,references){
    const contents=[...new Set([...notes,...references.map(entry=>entry.note)])];
    return contents.map(note=>{
      const refs=references.filter(entry=>entry.note===note).flatMap(entry=>entry.references);
      return (note?recordText(note):'')+sourceList(refs);
    });
  }
  function eventRow(person,event,index){
    const pieces=[], seen=new Set();
    function line(value,css,label){
      const key=comparisonKey(value);
      if(!key||seen.has(key))return;
      seen.add(key);
      pieces.push(`<p class="${css}">${label?`<span class="field-label">${label}</span> `:''}${safe(value)}</p>`);
    }
    if(event.assertion==='negative')pieces.push(recordText(event.date?t('По файлу событие не произошло в указанный период.','The file records no event during this period.'):
      t('В файле указано, что события не было.','The file records that this event did not occur.')));
    if(event.assertion==='uncertain')pieces.push(`<p class="missing-event">${t('Не подтверждено, что событие произошло.','The record does not establish that this event occurred.')}</p>`);
    if(event.familyId){
      const partners=[...new Set(person.partners.filter(link=>link.familyId===event.familyId).map(link=>link.id))];
      if(partners.length){
        const links=partners.map(id=>`<button class="person-link" ${act('person',id)}>${safe(name(byId(id)))}</button>`);
        pieces.push(`<div class="event-partners"><span class="field-label">${partners.length===1?t('Партнёр','Partner'):t('Партнёры','Partners')}</span> ${links.join(', ')}</div>`);
      }else if(event.type==='MARR'&&event.assertion!=='negative'){
        pieces.push(recordText(t('Имя партнёра в файле не указано.','The file does not name the partner.')));
      }
    }
    if(event.adoption){
      const adopters=event.adoption.parents.map(byId).filter(Boolean);
      if(adopters.length)pieces.push(`<div class="event-partners"><span class="field-label">${t('Усыновители','Adopting parents')}</span>
        ${adopters.map(p=>`<button class="person-link" ${act('person',p.id)}>${safe(name(p))}</button>`).join(', ')}</div>`);
    }
    line(event.value,'event-value');
    line(date(event.dateValue),'event-date');
    line(event.datePhrase,'event-date');
    const addressParts=value=>value.split(/[,;\n]/u).map(comparisonKey).filter(Boolean).sort().join('|');
    const sameAddress=event.place&&event.address&&(comparisonKey(event.place)===comparisonKey(event.address)||addressParts(event.place)===addressParts(event.address));
    const distinctAddress=event.place&&event.address&&!sameAddress;
    line(event.place,'event-place',distinctAddress?t('Место','Place'):'');
    if(!sameAddress)line(event.address,'event-address',distinctAddress?t('Адрес','Address'):'');
    if(event.type==='MARR'&&event.assertion==='recorded'){
      const noDate=!event.date,noPlace=!event.place&&!event.address;
      if(noDate||noPlace)pieces.push(`<p class="missing-event">${noDate&&noPlace?t('Дата и место брака в файле не указаны.','The file gives no date or place for this marriage.'):noDate?t('Дата брака в файле не указана.','The file gives no date for this marriage.'):t('Место брака в файле не указано.','The file gives no place for this marriage.')}</p>`);
    }
    const technical=[];
    for(const note of event.notes){
      const refs=event.noteReferences.filter(entry=>entry.note===note).flatMap(entry=>entry.references);
      if(/^Географическая привязка\s+LOC[-–]|^Geographic (?:reference|match)\s+LOC[-–]/iu.test(note)){
        technical.push(recordText(note)+sourceList(refs));continue;
      }
      if(!seen.has(comparisonKey(note))){
        const text=/^Статус single-source;\s*непроверенное утверждение исходного древа\.?$/iu.test(note)?
          t('В исходном древе указан один источник. Сведения не проверены.','The original tree lists one source. The information is unverified.'):note;
        line(text,'event-note record-text');
      }
      if(refs.length)pieces.push(sourceList(refs));
    }
    if(!pieces.length)pieces.push(`<p class="missing-event">${t('Подробности в файле не указаны.','No details are recorded in the file.')}</p>`);
    const location=technical.length?`<details class="geo-notes"><summary>${t('Как определено место','How the place was identified')}</summary>${technical.join('')}</details>`:'';
    return `<li class="timeline-event" data-type="${safe(event.type)}"><h4>${safe(tag(event))}</h4>${pieces.join('')}${sourceList(event.references)}
      ${hasPoint(event)?`<button class="plain" ${act('event',person.id+'|'+index)}>${ic('pin')}${mappable(event)?t('На карте','View on map'):t('Место события','Event location')}</button>`:''}${location}</li>`;
  }
  function chronology(events){
    function order(value){
      const firstDate=value?.trim().replace(/^(ABT|CAL|EST|BEF|AFT|FROM|TO|BET)\s+/i,'').replace(/^(GREGORIAN|@#DGREGORIAN@)\s+/i,'').split(/\s+(?:AND|TO)\s+/i)[0];
      const match=/^(?:(?:(\d{1,2}) )?([A-Z]{3}) )?(\d{1,4})(?: (BCE))?$/.exec(firstDate||'');
      if(!match||match[2]&&!months.includes(match[2]))return Infinity;
      const year=Number(match[3])*(match[4]?-1:1);
      return year*10000+(months.indexOf(match[2])+1)*100+Number(match[1]||0);
    }
    return events.map((event,i)=>({event,i,key:order(event.sortDate||event.dateValue)})).sort((a,b)=>a.key-b.key||a.i-b.i);
  }
  function personCard(){
    const p=byId(state.person),alt=p.names.filter(n=>n!==p.name),rels=relationButtons(p);
    const vital=years(p);
    const notes=noteList(p.notes,p.noteReferences);
    const namedSources=p.nameForms.filter(form=>form.references.length).map(form=>`<div class="name-sources"><strong>${safe(form.name||name(p))}</strong>${form.references.map(citationView).join('')}</div>`);
    return `<header class="person-card-head"><div class="person-identity"><div class="person-names"><h2 class="section-title" id="person-title" tabindex="-1">${safe(name(p))}</h2>
    ${vital?`<p class="subtle">${safe(vital)}</p>`:''}</div></div><button class="icon-btn" ${act('close-person')} aria-label="${t('Закрыть карточку','Close person record')}">${ic('close')}</button></header>
    <div class="detail card-body">
    <div class="inline-actions">${p.id===state.root?`<span class="caption">◎ ${t('Начало ветви','Starting person')}</span>`:`<button class="outlined" ${act('root',p.id)}>${ic('anchor')}${t('Построить от этого человека','Start tree here')}</button>`}</div>
    ${alt.length?`<p class="subtle"><strong>${t('Другие имена','Other names')}</strong> ${safe(alt.join(' · '))}</p>`:''}
    ${namedSources.length?`<details><summary>${t('Источники имён','Name sources')}</summary>${namedSources.join('')}</details>`:''}
    ${p.events.length?`<h3>${t('События и сведения','Events and facts')}</h3><ol class="timeline">${chronology(p.events).map(({event,i})=>eventRow(p,event,i)).join('')}</ol>`:''}
    ${rels?`<details><summary>${t('Связи с другими людьми','Relationships')}</summary>${rels}</details>`:''}
    ${notes.length?`<details><summary>${t('Заметки','Notes')} · ${notes.length}</summary>${notes.join('')}</details>`:''}
    ${p.references.length?`<details><summary>${t('Источники карточки','Record sources')} · ${p.references.length}</summary>${p.references.map(citationView).join('')}</details>`:''}
    ${p.media.length?`<details><summary>${t('Вложения','Attachments')} · ${p.media.length}</summary><div class="photo-grid">${p.media.map(photo).join('')}</div></details>`:''}
    <details><summary>${t('Исходная запись GEDCOM','Original GEDCOM record')}</summary><pre>${safe(p.raw)}</pre></details></div>`;
  }
  const searchFold=s=>String(s??'').normalize('NFKD').toLowerCase()
    .replace(/\p{Script=Latin}\p{M}+/gu,cluster=>cluster[0]).normalize('NFC').replaceAll('ё','е').replace(/\s+/g,' ').trim();
  const terms=query=>searchFold(query).split(' ').filter(Boolean);
  const matchesName=(names,words)=>names.some(form=>words.every(word=>form.includes(word)));
  function personMatcher(query){
    const words=terms(query);
    const key=query.trim().toLowerCase();
    return /^@[^@\s]+@$/.test(key) ? id=>id.toLowerCase()===key :
      id=>!words.length||matchesName(state.nameIndex.get(id),words);
  }
  function indexPeopleContext(people){
    const grouped=new Map(), context=new Map();
    for(const p of people){
      const key=searchFold(p.name);
      if(!grouped.has(key))grouped.set(key,[]);
      grouped.get(key).push(p);
    }
    for(const named of grouped.values()){
      const byDetails=new Map();
      for(const p of named){
        const location=['BIRT','DEAT','RESI'].flatMap(type=>p.events.find(e=>e.type===type&&e.assertion==='recorded'&&(e.place||e.address))||[])[0];
        const item={duplicate:named.length>1,location,relation:'',ordinal:0,total:0};
        context.set(p.id,item);
        const key=[p.birth,p.death,location?.type,location?.place||location?.address].map(searchFold).join('|');
        if(!byDetails.has(key))byDetails.set(key,[]);
        byDetails.get(key).push(p);
      }
      for(const similar of byDetails.values()){
        if(similar.length<2)continue;
        const byRelative=new Map();
        for(const p of similar){
          const contextInfo=context.get(p.id);
          contextInfo.relation=['parents','partners','children'].find(type=>(p[type]||[]).some(link=>byId(link.id)?.name&&link.status!=='challenged'))||'';
          const relatives=[...new Set((p[contextInfo.relation]||[]).filter(link=>link.status!=='challenged').map(link=>byId(link.id)?.name).filter(Boolean))].slice(0,2);
          contextInfo.relatives=relatives;
          const key=[contextInfo.relation,...relatives].map(searchFold).join('|');
          if(!byRelative.has(key))byRelative.set(key,[]);
          byRelative.get(key).push(contextInfo);
        }
        for(const equal of byRelative.values())if(equal.length>1)equal.forEach((item,i)=>{item.ordinal=i+1;item.total=equal.length;});
      }
    }
    return context;
  }
  function personListDetails(p){
    const context=state.peopleContext.get(p.id), location=context?.location, vital=years(p,context?.duplicate);
    const places={BIRT:t('Место рождения','Place of birth'),DEAT:t('Место смерти','Place of death'),RESI:t('Проживание','Residence')};
    const relation={parents:t('Родители','Parents'),partners:t('Партнёры','Partners'),children:t('Дети','Children')};
    return [vital,location&&places[location.type]+': '+(location.place||location.address),
      context?.relatives?.length&&relation[context.relation]+': '+context.relatives.join(', '),
      context?.ordinal&&(t('Запись','Record')+' '+treeNumber(context.ordinal)+' '+t('из','of')+' '+treeNumber(context.total))].filter(Boolean);
  }
  function personLinkLabel(p){
    const detail=state.peopleContext.get(p.id)?.duplicate&&personListDetails(p).join(' · ');
    return [name(p),detail].filter(Boolean).join(' · ');
  }
  function updatePeopleResults(from=0){
    const choose=state.tab==='choose', words=terms(state.query), matches=personMatcher(state.query);
    const collator=new Intl.Collator(pref.lang,{sensitivity:'base',numeric:true});
    const found=state.model.persons.filter(p=>matches(p.id)).sort((a,b)=>collator.compare(name(a),name(b)));
    const row=p=>{
      const details=personListDetails(p);
      const alias=words.length&&!matchesName([searchFold(p.name)],words)&&p.names.find(form=>matchesName([searchFold(form)],words));
      if(alias)details.unshift(t('Вариант имени','Name variant')+': '+alias);
      return `<button class="list-item person-row" ${act(choose?'root':'person',p.id)} ${choose?'':'aria-haspopup="dialog" aria-controls="person-card"'}><strong>${safe(name(p))}</strong>${details.length?`<small class="person-meta">${details.map(s=>`<span>${safe(s)}</span>`).join(' ')}</small>`:''}</button>`;
    };
    const results=$('people-results'),rows=found.slice(from,state.peopleLimit).map(row).join('');
    if(from)results.insertAdjacentHTML('beforeend',rows);
    else results.innerHTML=rows;
    const message=t('Найдено','Matches')+' · '+treeNumber(found.length)+
      (found.length>state.peopleLimit?' · '+t('Показано','Shown')+' '+treeNumber(state.peopleLimit):'');
    if($('people-count').textContent!==message)$('people-count').textContent=message;
    $('people-empty').hidden=found.length>0;
    $('more-people').hidden=found.length<=state.peopleLimit;
    if(from)results.children[from]?.focus();
  }
  function people(){
    const choose=state.tab==='choose';
    return `<section class="panel people-sheet"><h2 class="section-title" id="people-title" tabindex="-1">${choose?t('От кого построить древо?','Who would you like to start with?'):t('Указатель людей','People index')}</h2>
    <p class="people-help">${choose?t('Выберите имя в списке. Этот человек станет началом вашей ветви.','Choose a person from the list to make them the starting point of your tree.'):t('Выберите имя, чтобы прочитать карточку.','Choose a name to open the person’s record.')}</p>
    ${choose&&state.model.incomplete?`<p class="file-warning">${t('У файла отсутствует заголовок или отметка конца GEDCOM. Возможно, выгрузка неполная.','The GEDCOM header or end marker is missing. The export may be incomplete.')}</p>`:''}
    ${choose ? `<div class="choose-tree-actions"><button class="outlined" ${act('show-entire')}>${ic('tree')}${t('Открыть все ветви','Open all branches')}</button></div>` : ''}
    <label class="form-row"><span>${t('Поиск по имени или фамилии','Search by name or surname')}</span><input type="search" id="search" value="${safe(state.query)}" placeholder="${t('Можно ввести фамилию при рождении','You can also enter a surname at birth')}"></label>
    <p id="people-count" class="caption list-count" role="status" aria-atomic="true"></p>
    <div id="people-results" class="list"></div>
    <p id="people-empty" class="empty" hidden>${t('Попробуйте другую фамилию или часть имени.','Try another surname or part of a name.')}</p>
    <button id="more-people" class="outlined" ${act('more-people')} hidden>${t('Показать ещё','Show more')}</button></section>`;
  }
  function indexMaterials(model){
    const links=new Map(),seen=new Map();
    function link(key,p,event=null,form=''){
      if(!links.has(key)){links.set(key,[]);seen.set(key,new Set());}
      const signature=JSON.stringify([p.id,event?.id,form]),unique=seen.get(key);
      if(unique.has(signature))return;
      unique.add(signature);links.get(key).push({p,event,form});
    }
    function linkCitationMedia(references,p,event=null,form=''){
      for(const ref of references)for(const media of ref.media)link(media,p,event,form);
    }
    function linkNoteCitations(notes,p){
      for(const note of notes){
        for(const ref of note.references)if(ref.id)link(ref.id,p);
        linkCitationMedia(note.references,p);
      }
    }
    for(const p of model.persons){
      const cited=new Set(),attached=new Set();
      for(const event of p.events){
        for(const id of event.sourceIds){link(id,p,event);cited.add(id);}
        for(const media of event.media){link(media,p,event);attached.add(media);}
        linkCitationMedia(event.references,p,event);
        for(const note of event.noteReferences)linkCitationMedia(note.references,p,event);
      }
      for(const ref of p.references)if(ref.id&&!cited.has(ref.id))link(ref.id,p);
      linkCitationMedia(p.references,p);
      linkNoteCitations(p.noteReferences,p);
      for(const form of p.nameForms){
        for(const ref of form.references)if(ref.id)link(ref.id,p,null,form.name);
        linkCitationMedia(form.references,p,null,form.name);
      }
      for(const media of p.media)if(!attached.has(media))link(media,p);
    }
    for(const family of model.families){
      const members=family.partners.length?family.partners:family.children;
      for(const id of members){
        const p=byId(id);if(!p)continue;
        for(const item of [...family.sourceIds,...family.media]){
          if(!links.get(item)?.some(ref=>ref.p===p))link(item,p);
        }
        linkCitationMedia(family.references,p);
        linkNoteCitations(family.noteReferences,p);
      }
    }
    for(const source of model.sources)for(const media of source.media){
      for(const ref of links.get(source.id)||[])link(media,ref.p,ref.event,ref.form);
    }
    return links;
  }
  function materialRecord(item,isMedia,index){
    const refs=state.materialLinks.get(isMedia?item:item.id)||[];
    const names=[...new Set(refs.map(ref=>ref.p))].map(name);
    const untitled=t('Источник без названия','Untitled source');
    const title=item.title||untitled, type=isMedia?(item.image?t('Изображение','Image'):t('Вложение','Attachment')):t('Источник','Source');
    const preview=isMedia&&photoUrl(item)?`<img class="material-thumb" loading="lazy" src="${safe(photoUrl(item))}" alt="">`:ic(isMedia?'file':'book','material-icon');
    const firstEvent=refs.find(ref=>ref.event)?.event;
    const subtitle=[type,names.slice(0,2).join(', ')+(names.length>2?'…':''),firstEvent&&[tag(firstEvent),date(firstEvent.date)].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
    return `<details class="material" data-kind="${isMedia?'media':'source'}" data-index="${index}"><summary>${preview}<span><strong>${safe(title)}</strong><small>${safe(subtitle)}</small></span><span class="disclosure" aria-hidden="true">›</span></summary><div class="material-body"></div></details>`;
  }
  function materialData(panel){
    const m=state.model,index=Number(panel.dataset.index),isMedia=panel.dataset.kind==='media';
    const item=isMedia?m.media[index]:(m.sources[index]||m.literalSources[index-m.sources.length]);
    return {item,isMedia,refs:state.materialLinks.get(isMedia?item:item?.id)||[]};
  }
  function materialRelated(panel,from=0){
    const {refs}=materialData(panel),list=panel.querySelector('.material-related'),more=panel.querySelector('[data-action="more-material-links"]');
    const end=from+24;
    list.insertAdjacentHTML('beforeend',refs.slice(from,end).map(ref=>{
      const context=ref.event?[tag(ref.event),date(ref.event.date),ref.event.place].filter(Boolean).join(' · '):ref.form?t('Имя: ','Name: ')+ref.form:'';
      return `<li><button class="plain person-link" ${act('person',ref.p.id)}>${safe(personLinkLabel(ref.p))}</button>${context?`<small>${safe(context)}</small>`:''}</li>`;
    }).join(''));
    more.hidden=refs.length<=end;
    if(from)list.children[from]?.querySelector('button').focus();
  }
  function openMaterial(panel){
    const body=panel.querySelector('.material-body');if(body.hasChildNodes())return;
    const {item,isMedia,refs}=materialData(panel);
    if(!item)return;
    const info=isMedia?photo(item):sourceContents(item);
    body.innerHTML=info+
      (refs.length?`<h3 class="material-related-title">${t('Связанные записи','Related records')} · ${treeNumber(refs.length)}</h3>
        <ul class="material-related"></ul><button class="outlined" ${act('more-material-links')}>${t('Показать ещё записи','Show more related records')}</button>`:'')+
      (!refs.length&&!info?t('В файле записано только название.','Only the title is recorded in the file.'):'');
    if(refs.length)materialRelated(panel);
  }
  function materialItems(){
    const entries=(items,media)=>items.map((item,index)=>({item,media,index}));
    return [
      ...(state.archiveType==='sources'?[]:entries(state.model.media,true)),
      ...(state.archiveType==='media'?[]:entries([...state.model.sources,...state.model.literalSources],false))
    ];
  }
  function moreMaterials(){
    const from=state.archiveLimit, list=$('material-list'), items=materialItems();
    state.archiveLimit+=50;
    list.insertAdjacentHTML('beforeend',items.slice(from,state.archiveLimit).map(x=>materialRecord(x.item,x.media,x.index)).join(''));
    window.AtlasDraw.icons(list);
    list.children[from]?.querySelector('summary').focus();
    $('more-materials').hidden=items.length<=state.archiveLimit;
  }
  function attachmentStatus(){
    return state.attachedCount?t('Подключено файлов','Files linked')+' · '+treeNumber(state.attachedCount):
      t('В этой папке новых соответствий не найдено.','No additional matches were found in this folder.');
  }
  function archive(){
    const m=state.model,media=m.media,src=[...m.sources,...m.literalSources];
    state.materialLinks??=indexMaterials(m);
    const items=materialItems();
    const tabs=[['all',t('Все','All'),src.length+media.length],['sources',t('Источники','Sources'),src.length],['media',t('Вложения','Attachments'),media.length]];
    const canAttach=media.some(v=>v.image&&!v.url&&!/^(?:https?:|data:|blob:|\/\/)/i.test(v.path));
    return `<section class="panel materials-sheet"><h2 id="materials-title" tabindex="-1" class="section-title">${t('Материалы','Materials')}</h2>
      <p class="people-help">${t('Здесь собраны источники и вложения из файла. Откройте материал, чтобы увидеть, к кому он относится.','Here are the sources and attachments in your file. Open an item to see whom it relates to.')}</p>
      <div class="choices material-filters" role="group" aria-label="${t('Виды материалов','Material types')}">${tabs.map(([k,l,n])=>`<button class="choice" ${act('materials-filter',k)} ${pressed(state.archiveType===k)}>${l} · ${n}</button>`).join('')}</div>
      ${state.archiveType!=='sources'&&(canAttach||state.attachedCount!==null)?`<div class="inline-actions">
        ${canAttach?`<button class="outlined" ${act('media-folder')}>${ic('upload')}${t('Подключить папку фотографий','Choose a photo folder')}</button>`:''}
        ${state.attachedCount!==null?`<p class="caption">${attachmentStatus()}</p>`:''}</div>`:''}
      <div id="material-list" class="material-list">${items.slice(0,state.archiveLimit).map(x=>materialRecord(x.item,x.media,x.index)).join('')||`<p class="empty">${t('Таких материалов в файле нет.','There are no materials of this kind in the file.')}</p>`}</div>
      <button id="more-materials" class="outlined" ${act('more-archive')} ${items.length>state.archiveLimit?'':'hidden'}>${t('Показать ещё','Show more')}</button>
      <details class="technical"><summary>${t('Исходные записи GEDCOM','Original GEDCOM records')}</summary><p>${t('Техническое представление для сверки с исходным файлом.','Technical view for checking the original file.')}</p><label class="form-row"><span>${t('Запись','Record')}</span><select id="raw-record"></select></label><pre id="raw-preview"></pre></details></section>`;
  }
  const hasPoint=e=>Number.isFinite(e.lat)&&Number.isFinite(e.lon);
  const mappable=e=>hasPoint(e)&&Math.abs(e.lat)<=window.AtlasMap.MAX_LATITUDE;
  function place(rec){
    if(rec.event.streetDemo){const h=window.AtlasHistoricalStreet;return h.label[pref.lang]+', '+h.city[pref.lang];}
    return rec.event.historicalName||rec.event.mapPlace||t('Место события','Event location');
  }
  function precision(e){
    if(!hasPoint(e))return t('Без координат','No coordinates');
    if(e.positionType==='declared-street')return t('Улица по записи GEDCOM','Street as recorded in GEDCOM');
    const levels={street:t('Улица','Street'),locality:t('Населённый пункт','Locality'),region:t('Регион','Region'),country:t('Страна','Country')};
    return levels[e.precision]||t('Точность не указана','Precision unspecified');
  }
  function safeMapSource(value){
    try {
      const url=new URL(value);
      return ['http:','https:'].includes(url.protocol)?url:null;
    }catch{return null;}
  }
  function mapSourceLink(url,title){
    const insecure=url.protocol==='http:';
    const description=insecure?'map-source-host map-source-warning':'map-source-host';
    return `<p class="caption" id="map-source-host">${t('Сайт назначения','Destination site')} <bdi>${safe(url.host)}</bdi></p>
      ${insecure?`<p class="caption" id="map-source-warning"><strong>${t('Незащищённое соединение (HTTP).','Unencrypted connection (HTTP).')}</strong>
        ${t('Открывайте ссылку, только если доверяете сайту.','Follow this link only if you trust the site.')}</p>`:''}
      <a href="${safe(url.href)}" rel="noopener noreferrer" target="_blank" aria-describedby="${description}">${safe(title)}</a>`;
  }
  function mapCard(rec) {
    if(!rec)return '';
    const e=rec.event,h=e.streetDemo?window.AtlasHistoricalStreet:null;
    const sourceUrl=safeMapSource(h?.sourceUrl||e.geoSourceUrl);
    const sourceTitle=h?.sourceLabel[pref.lang]||e.geoSource||t('Источник названия','Name source');
    const locationNote=h?h.positionNote[pref.lang]:e.geoNote;
    const zoom={street:15,locality:11,region:6,country:4}[e.precision]||9;
    const latLon=encodeURIComponent(e.lat+','+e.lon);
    const links=hasPoint(e)?[
      ['Google Maps',e.precision==='street'?'https://www.google.com/maps/search/?api=1&query='+latLon:'https://www.google.com/maps/@?api=1&map_action=map&center='+latLon+'&zoom='+zoom],
      [t('Яндекс Карты','Yandex Maps'),'https://yandex.ru/maps/?'+(e.precision==='street'?'pt=':'ll=')+encodeURIComponent(e.lon+','+e.lat)+'&z='+zoom+'&l=map']
    ]:[];
    return `${mapSheetHeading(place(rec),state.mapGroup?'group':state.mapReturnList?'list':'')}
    <div class="sheet-body"><p class="event-kind">${safe([!rec.people.length&&e.familyId?t('Семейное событие','Family event'):'',tag(e),date(e.date)].filter(Boolean).join(' · '))}</p>
    ${rec.people.length?`<div class="choices">${rec.people.map(p=>`<button class="plain person-link" ${act('map-person',p.id)}>${ic('person')}${safe(personLinkLabel(p))}</button>`).join('')}</div>`:''}
    <p class="map-field"><strong>${t('Точность','Precision')}</strong> ${precision(e)}</p>
    ${h?`<p class="map-field"><strong>${t('Сегодня','Today')}</strong> ${safe(h.modernLabel[pref.lang]+', '+h.modernCity[pref.lang])}</p>`:''}
    ${e.historicalFrom&&!h?`<p class="subtle">${t('Даты названия','Name documented for')} · ${safe(e.historicalFrom)}${e.historicalFrom!==e.historicalTo?'–'+safe(e.historicalTo):''}</p>`:''}
    ${locationNote||sourceUrl||e.geoSource||e.positionType==='overview'?`<details><summary>${t('Привязка и источник','Location and source')}</summary>${locationNote?recordText(locationNote):''}${e.positionType==='overview'?`<p class="caption">${t('Координаты обзорной метки округлены примерно до километра.','Overview coordinates are rounded to roughly one kilometre.')}</p>`:''}${sourceUrl?mapSourceLink(sourceUrl,sourceTitle):safe(e.geoSource||'')}</details>`:''}
    ${hasPoint(e)&&!mappable(e)?`<p class="caption">${t('Широта за пределами основы этой карты.','This latitude lies outside the basemap coverage.')}</p>`:''}
    ${links.length?`<div class="external-maps">${links.map(([label,url])=>`<a class="link-btn" target="_blank" rel="noreferrer" href="${safe(url)}">${label}${ic('link')}</a>`).join('')}</div>`:`<p class="caption">${t('В файле есть название места. Координаты не указаны.','The file contains a place name without coordinates.')}</p>`}</div>`;
  }
  function closeMapButton(){return `<button class="icon-btn" ${act('close-map-sheet')} aria-label="${t('Закрыть плашку','Close panel')}">${ic('close')}</button>`;}
  function mapSheetHeading(title,back=''){
    const label=back==='group'?t('К событиям метки','Back to marker events'):t('К списку мест','Back to places');
    return `<div class="sheet-head"><div class="sheet-actions">
      ${back?`<button class="icon-btn" type="button" ${act(back==='group'?'map-group-back':'map-list-back')} aria-label="${label}" title="${label}">${ic('left')}</button>`:''}${closeMapButton()}
      </div><h3 id="map-card-title" tabindex="-1">${safe(title)}</h3></div>`;
  }
  function mapSheetContent(){
    if(state.mapSheet==='detail')return mapCard(state.records.find(r=>r.key===state.mapKey));
    const grouped=state.mapSheet==='group';
    if(!grouped&&state.mapSheet!=='list')return '';
    const records=grouped?state.records.filter(rec=>state.mapGroup.has(rec.key)):state.records;
    const title=grouped?t('События у метки','Events at marker'):t('Места и события','Places and events');
    const firstPlace=grouped&&records.length?place(records[0]):'';
    const commonPlace=firstPlace&&records.every(rec=>place(rec)===firstPlace)?firstPlace:'';
    const caption=grouped?[commonPlace,t('Событий','Events')+' · '+treeNumber(records.length)].filter(Boolean).join(' · '):
      t('На карте','On the map')+' · '+records.filter(rec=>mappable(rec.event)).length+' / '+records.length;
    const limit=grouped?state.mapGroupLimit:state.mapLimit;
    const items=records.slice(0,limit).map(rec=>{
      const heading=grouped?tag(rec.event):place(rec);
      const context=grouped?(commonPlace?'':place(rec)):tag(rec.event);
      return `<button class="list-item" ${act(grouped?'map-group-case':'map-case',rec.key)}><strong>${safe(heading)}</strong>
        <small>${safe([rec.people.map(name).join(', '),context,date(rec.event.date),
          hasPoint(rec.event)&&!mappable(rec.event)?t('Вне границ карты','Outside map coverage'):precision(rec.event)].filter(Boolean).join(' · '))}</small></button>`;
    }).join('');
    return `${mapSheetHeading(title)}<div class="sheet-body"><p class="caption">${safe(caption)}</p><div class="list">
      ${items||`<p>${t('В файле нет событий с указанным местом.','No event places are recorded in the file.')}</p>`}</div>
      ${records.length>limit?`<button class="outlined" ${act(grouped?'more-map-group':'more-places')}>${t('Показать ещё','Show more')}</button>`:''}</div>`;
  }
  function mapView() {
    return `<section class="map-work" aria-label="${t('Карта событий','Event map')}"><div id="map-stage" class="world-stage"><div id="map-canvas" role="region" tabindex="0" aria-label="${t('Карта. Стрелки перемещают вид, плюс и минус меняют масштаб.','Map. Arrow keys pan, plus and minus change the zoom.')}"></div><div class="map-pins"></div></div>
    <div class="map-heading"><h2 class="section-title">${t('Карта событий','Event map')}</h2><button class="outlined" ${act('map-list')} aria-controls="map-sheet" aria-expanded="${state.mapSheet==='list'}">${ic('pin')}${t('Места','Places')}</button>
    <button class="icon-btn" ${act('map-fullscreen')} aria-label="${t('Карта на весь экран','Full-screen map')}" title="${t('Карта на весь экран','Full-screen map')}" aria-pressed="false">${ic('fullscreen')}</button></div>
    <div class="map-tools" role="group" aria-label="${t('Масштаб и положение карты','Map zoom and position')}">
      <button class="icon-btn" ${act('zoom','1')} aria-label="${t('Увеличить масштаб','Zoom in')}">${ic('plus')}</button>
      <button class="icon-btn" ${act('zoom','-1')} aria-label="${t('Уменьшить масштаб','Zoom out')}">${ic('minus')}</button>
      <button class="icon-btn" ${act('fit-events')} title="${t('Все события','Fit all events')}" aria-label="${t('Все события','Fit all events')}">${ic('anchor')}</button>
      <button class="icon-btn" ${act('world')} title="${t('Весь мир','World view')}" aria-label="${t('Весь мир','World view')}">${ic('globe')}</button>
      ${panControls('map')}
    </div>
    <div class="map-bottom"><span id="map-feedback" class="caption" role="status"></span></div>
    <div class="map-credit"><span class="credit-wide">${t('Современная основа','Present-day basemap')} · <a href="https://www.naturalearthdata.com/" rel="noreferrer" target="_blank">Natural Earth</a> · <a href="https://openfreemap.org/" rel="noreferrer" target="_blank">OpenFreeMap</a> · <a href="https://openmaptiles.org/" rel="noreferrer" target="_blank">© OpenMapTiles</a> · </span><a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank" aria-label="${t('© Участники OpenStreetMap','© OpenStreetMap contributors')}">© OpenStreetMap</a>
    <details class="credit-more"><summary aria-label="${t('Источники карты','Map attribution')}" title="${t('Источники карты','Map attribution')}">${ic('book')}</summary><div class="credit-panel"><strong>${t('Современная основа','Present-day basemap')}</strong>
    <a href="https://www.naturalearthdata.com/" rel="noreferrer" target="_blank">Natural Earth</a><a href="https://openfreemap.org/" rel="noreferrer" target="_blank">OpenFreeMap</a><a href="https://openmaptiles.org/" rel="noreferrer" target="_blank">© OpenMapTiles</a></div></details></div>
    <aside class="map-sheet" id="map-sheet" aria-labelledby="map-card-title" ${state.mapSheet?'':'hidden'}>${mapSheetContent()}</aside></section>`;
  }
  let map=null,mapOpener=null;
  async function mountMap() {
    const stage=$('map-stage');if(!stage||!window.AtlasMap)return;
    const tools=stage.parentElement.querySelectorAll('.map-tools button');
    tools.forEach(b=>b.disabled=true);stage.setAttribute('aria-busy','true');
    try{
      await window.AtlasMap.ready();if(!stage.isConnected)return;
      const records=state.records.filter(r=>mappable(r.event)).map(r=>({key:r.key,lat:r.event.lat,lon:r.event.lon,precision:r.event.precision,place:place(r),
        name:r.people.length?name(r.people[0]):tag(r.event),streetDemo:!!r.event.streetDemo}));
      map=window.AtlasMap.mount(stage,{records,selectedKey:state.mapKey,locale:pref.lang,view:state.mapView,offline:!pref.onlineMap,
        onSelect:openMarker});
      tools.forEach(b=>b.disabled=false);
      if(state.pendingLocate){map.select(state.pendingLocate,true);state.pendingLocate='';}
    }catch{if(stage.isConnected)$('map-feedback').textContent=t('Картографическая основа не загрузилась. Места доступны списком.','The basemap did not load. Use the places list.');}
    finally{stage.removeAttribute('aria-busy');}
  }
  let treeCamera = null, treeNodes = new Map();
  const relatedTreeNodes = new Set();
  function mountTree(plan) {
    const viewport = $('tree-viewport');
    const unlinked = viewport.querySelector('.unlinked-grid');
    if(unlinked)unlinked.style.setProperty('--unlinked-columns',unlinked.dataset.columns);
    treeNodes = new Map([...viewport.querySelectorAll('.person-node')].map(node => [node.dataset.node, node]));
    const saved = state.treePosition, output = $('tree-scale');
    const [out, into] = document.querySelectorAll('[data-action="tree-zoom"]');
    treeCamera = window.AtlasTree.mount(viewport, {
      plan, saved,
      onMove: hideTip, onPortrait: loadNodePortrait,
      onScale(scale, min, max) {
        const value = (scale < .01 ? (scale * 100).toFixed(1) : Math.round(scale * 100)) + '%';
        if (output.textContent !== value) output.textContent = value;
        out.disabled = scale <= min + .00001;
        into.disabled = scale >= max - .00001;
      }
    });
    updateTreeSelection(state.treeSelection);
    updateTreeSearch({center: !saved});
  }
  function releaseTree(keepPosition) {
    if (!keepPosition) state.treePosition = null;
    if (!treeCamera) return;
    if (keepPosition) state.treePosition = treeCamera.snapshot();
    treeCamera.destroy();
    treeCamera = null;
    treeNodes.clear();
    relatedTreeNodes.clear();
  }
  function updateTreeSelection(id) {
    const previous = treeNodes.get(state.treeSelection), selected = treeNodes.get(id);
    previous?.removeAttribute('aria-current');
    previous?.removeAttribute('aria-haspopup');
    for (const node of relatedTreeNodes) node.removeAttribute('data-related');
    relatedTreeNodes.clear();
    state.treeSelection = selected ? id : '';
    const related = treeCamera?.trace(state.treeMatch, state.treeSelection);
    if (!selected) return;
    selected.setAttribute('aria-current', 'true');
    selected.setAttribute('aria-haspopup', 'dialog');
    for (const person of related || []) {
      const node = treeNodes.get(person);
      node.setAttribute('data-related', '');
      relatedTreeNodes.add(node);
    }
  }
  function clearTreeSelection() {
    if (!state.treeSelection) return;
    updateTreeSelection('');
    announce(t('Выделение снято.','Selection cleared.'));
  }
  const treeNumber = n => new Intl.NumberFormat(pref.lang).format(n);
  function updateTreeSearch({center = true, step = 0} = {}) {
    const input = $('tree-search');
    if (!input) return;
    const words = terms(state.treeQuery);
    const found = new Set();
    if (words.length) {
      const matches=personMatcher(state.treeQuery);
      for (const id of state.nameIndex.keys()) if (matches(id)) found.add(id);
    }
    const visible = [...treeNodes.keys()].filter(id => found.has(id));
    let current = visible.indexOf(state.treeMatch);
    if (visible.length) current = current < 0 ? 0 : (current + step + visible.length) % visible.length;
    state.treeMatch = visible[current] || '';
    for (const [id, node] of treeNodes) {
      const target = id === state.treeMatch ? 'current' : found.has(id) ? 'yes' : '';
      if ((node.dataset.match || '') === target) continue;
      if (target) node.dataset.match = target;
      else delete node.dataset.match;
    }
    const elsewhere = found.size - visible.length;
    const status = $('tree-search-status');
    let message = t('Люди на схеме','People in view') + ' · ' + treeNumber(treeNodes.size);
    if (words.length) {
      const count = treeNumber(found.size);
      if (!found.size) message = t('Совпадений нет','No matches');
      else if (!visible.length) message = t('Совпадений вне текущей схемы','Matches outside this view') + ' · ' + count;
      else {
        message = t('Совпадение','Match') + ' ' + treeNumber(current + 1) + ' ' + t('из','of') + ' ' + treeNumber(visible.length);
        if (elsewhere) message += ' · ' + t('Вне текущей схемы','Outside this view') + ' ' + treeNumber(elsewhere);
      }
    }
    if (status.textContent !== message) status.textContent = message;
    $('tree-match-buttons').hidden = visible.length < 2;
    $('tree-show-entire').hidden = elsewhere === 0;
    document.querySelector('[data-action="tree-clear"]').hidden = !input.value;
    treeCamera?.trace(state.treeMatch, state.treeSelection);
    if (center && state.treeMatch) treeCamera?.locate(state.treeMatch, true);
  }
  function clearTreeSearch() {
    const input = $('tree-search');
    if (!input) return;
    state.treeQuery = input.value = '';
    input.focus({preventScroll:true});
    updateTreeSearch({center:false});
  }
  function changeTreeMode(mode, fromSearch = false) {
    releaseTree(false);
    state.mode = mode;
    if(mode!=='all')state.branchMode=mode;
    if (!viewingTree()) {
      state.tab = 'choose';
      state.query = '';
      state.peopleLimit = 36;
      render(false);
      $('people-title').focus();
      return;
    }
    const wasReading = state.tab === 'tree';
    state.tab = 'tree';
    render(wasReading && !fromSearch);
    if (!wasReading) $('tree-title').focus({preventScroll:true});
    if (fromSearch) $('tree-search').focus({preventScroll:true});
    if (!wasReading) window.scrollTo(0,0);
  }
  function token(){
    const e=document.activeElement;if(!e||e===document.body)return null;
    return e.id?{id:e.id}:e.dataset.action?{action:e.dataset.action,value:e.dataset.value}:null;
  }
  function restore(v,parent=document){
    if(!v)return;
    const el=v.id?$(v.id):[...parent.querySelectorAll('[data-action]')].find(e=>e.dataset.action===v.action&&e.dataset.value===v.value);
    el?.focus({preventScroll:true});
  }
  function paint(){window.AtlasDraw.icons();treeCamera?.refresh();map?.refresh();}
  function render(keep=true){
    const focus=keep?token():null;
    hideTip();if(map){state.mapView=map.snapshot();map.destroy();map=null;}
    releaseTree(true);
    theme();document.documentElement.dataset.view=state.model?state.tab:'start';
    document.documentElement.dataset.rail=state.railSmall?'small':'wide';header();
    const plan = state.tab==='tree' && state.model ? window.AtlasTree.layout(state.treeIndex, state) : null;
    state.privacyOpen=$('privacy-note')?.open??state.privacyOpen;
    const content=state.model?(plan?tree(plan):state.tab==='map'?mapView():state.tab==='archive'?archive():people()):cover();
    $('main').innerHTML=state.model?`<div id="workspace" class="${viewingTree()?'with-nav':''}">${toolbar()}<div class="workspace-content">${content}</div></div>`:content;
    if($('people-results'))updatePeopleResults();
    syncMapFull();
    mountMap();
    if(plan)mountTree(plan);
    window.AtlasDraw.icons();
    updateImportNotice();
    if(focus&&!$('settings').open)restore(focus);
  }
  function settings() {
    const d=$('settings'),p=[
      ['paper',t('Архивная бумага','Archive paper')],['light',t('Светлый','Light')],['dark',t('Тёмный','Dark')],['soft',t('Мягкий','Soft')],['contrast',t('Жёлтый на чёрном','Yellow on black')]
    ];
    const choice=(action,key,title,current)=>`<button class="choice" ${act(action,key)} ${pressed(current===key)}>${title}</button>`;
    const slider=(key,label,min,max,step,value,out)=>`<div class="slider-row"><label for="read-${key}">${label}</label><output for="read-${key}" id="val-${key}">${out}</output><input id="read-${key}" data-read="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></div>`;
    d.innerHTML=`<div class="dialog-title"><h2 id="settings-title" class="section-title">${t('Настройки чтения','Reading settings')}</h2><button class="icon-btn" ${act('close-settings')} aria-label="${t('Закрыть','Close')}">${ic('close')}</button></div>
      <fieldset><legend>${t('Цветовая тема','Colour theme')}</legend><div class="choices">${p.map(([k,l])=>choice('theme',k,l,pref.theme)).join('')}</div></fieldset>
      <fieldset><legend>${t('Шрифт всего интерфейса','Interface font')}</legend><div class="choices">${choice('font','script',t('Рукописный · Caveat','Handwritten · Caveat'),pref.font)}${choice('font','sans',t('Без засечек · Inter','Sans serif · Inter'),pref.font)}</div></fieldset>
      ${slider('size',t('Размер текста','Text size'),100,200,10,pref.size,pref.size+'%')}
      ${slider('leading',t('Межстрочный интервал','Line spacing'),1.45,2.25,.05,pref.leading,pref.leading.toFixed(2))}
      ${slider('tracking',t('Межбуквенный интервал','Letter spacing'),0,.15,.01,pref.tracking,pref.tracking.toFixed(2)+' em')}
      <fieldset><legend>${t('Карта','Map')}</legend>${onlineMapControl('settings-map-description')}</fieldset>
      <div class="dialog-end"><button class="plain" ${act('reset')}>${t('Сбросить настройки','Reset settings')}</button><button class="primary" ${act('close-settings')}>${t('Готово','Done')}</button></div>`;
    window.AtlasDraw.icons(d);
  }
  function patchSettings(){
    theme();queueReadingPaint();
    const d=$('settings');
    for(const button of d.querySelectorAll('.choice'))button.setAttribute('aria-pressed',pref[button.dataset.action]===button.dataset.value);
    for(const input of d.querySelectorAll('[data-read]')){const key=input.dataset.read;input.value=pref[key];readingOutput(key);}
  }
  let readingFrame=0;
  function queueReadingPaint(){
    if(!readingFrame)readingFrame=requestAnimationFrame(()=>{readingFrame=0;paint();});
  }
  const forcedColors=matchMedia('(forced-colors: active)');
  forcedColors.addEventListener('change',queueReadingPaint);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(forcedColors.matches)queueReadingPaint();});
  function readingOutput(key){$('val-'+key).textContent=key==='size'?pref[key]+'%':pref[key].toFixed(2)+(key==='tracking'?' em':'');}
  let activeImport;
  function announce(message){$('status').textContent=message;}
  function updateImportNotice(){
    const pending=Boolean(activeImport);
    $('import-notice').hidden=!pending;
    if(pending){
      $('main').setAttribute('aria-busy','true');
      $('import-message').textContent=t('Читаем файл на этом устройстве','Reading the file on this device');
      $('import-notice').querySelector('button').textContent=t('Отменить','Cancel');
    }else $('main').removeAttribute('aria-busy');
  }
  function cancelImport(showStatus=false){
    if(!activeImport)return;
    activeImport.abort();activeImport=null;updateImportNotice();
    if(showStatus){
      announce(t('Открытие файла отменено.','File import cancelled.'));
      document.querySelector('[data-action="open"]')?.focus({preventScroll:true});
    }
  }
  function updateImportError(){
    const code=state.importError;
    if(!code){$('error').hidden=true;$('error-msg').textContent='';return;}
    const messages={
      noPeople:t('В файле не найдены записи людей.','No person records were found.'),
      duplicateId:t('В файле повторяется идентификатор записи.','The file contains a duplicate record identifier.'),
      unsupportedVersion:t('Эта версия GEDCOM пока не поддерживается.','This GEDCOM version is not supported yet.'),
      encoding:t('Не удалось прочитать кодировку файла.','The file encoding could not be read.'),
      fileSize:t('Файл превышает лимит локального импортёра.','The file exceeds the local importer limit.'),
      missingGedcom:t('В архиве отсутствует gedcom.ged.','The archive has no gedcom.ged.'),
      archiveFormat:t('Не удалось распаковать GEDZIP.','The GEDZIP archive could not be opened.'),
      archiveLibrary:t('Локальная библиотека распаковки недоступна.','The local archive reader is unavailable.'),
      importTimeout:t('Чтение заняло больше минуты, и импорт остановлен. Попробуйте открыть GEDCOM без вложений.',
        'Import stopped after one minute. Try opening a GEDCOM file without attachments.'),
      importUnavailable:t('Не удалось запустить импорт. Обновите страницу или попробуйте другой браузер.',
        'Could not start the importer. Reload the page or try another browser.')
    };
    const message=Object.hasOwn(messages,code)?messages[code]:
      t('Не удалось прочитать файл. Выберите GEDCOM (.ged) или GEDZIP (.gdz).','Unable to read the file. Choose a GEDCOM (.ged) or GEDZIP (.gdz) file.');
    $('error').hidden=false;
    if($('error-msg').textContent!==message)$('error-msg').textContent=message;
  }
  function clearError(){state.importError='';updateImportError();}
  function clearModel(){
    dismissPerson(false);dismissTreePhoto(false);releaseTree(false);map?.destroy();map=null;mapOpener=null;state.mapView=null;state.pendingLocate='';state.peopleContext.clear();state.materialLinks=null;
    state.model?.dispose?.();state.model=null;state.people.clear();state.sourceById.clear();state.eventKeys.clear();state.records=[];state.person=state.root=state.mapKey=state.fileName=state.query='';
    state.archiveIndex=null;state.attachedCount=null;state.demo=false;state.mapSheet='';state.mapGroup=null;state.mapReturnList=false;
    state.treeIndex=null;state.nameIndex.clear();state.treeQuery=state.treeMatch=state.treeSelection='';
  }
  function enter(model,fileName,demo) {
    clearModel();clearError();
    Object.assign(state,{model,fileName,demo,tab:'choose',mode:'branch',branchMode:'branch',depth:2,query:'',peopleLimit:36,mapLimit:40,mapSheet:'',archiveLimit:32,archiveType:'all'});
    state.people=new Map(model.persons.map(p=>[p.id,p]));
    state.peopleContext=indexPeopleContext(model.persons);
    state.treeIndex = window.AtlasTree.index(model);
    state.nameIndex=new Map(model.persons.map(person=>[person.id,person.names.map(searchFold)]));
    state.sourceById=new Map(model.sources.map(source=>[source.id,source]));
    const familyEvents=new Map();
    for(const p of model.persons) p.events.forEach((event,i)=>{
      if(!event.place&&!event.address&&!hasPoint(event))return;
      const key=p.id+'|'+i, existing=event.familyId&&familyEvents.get(event.id);
      if(existing){existing.people.push(p);state.eventKeys.set(key,existing.key);return;}
      const rec={key,people:[p],event};
      state.records.push(rec);state.eventKeys.set(key,key);
      if(event.familyId&&event.id)familyEvents.set(event.id,rec);
    });
    for(const family of model.families)for(const event of family.events){
      if(familyEvents.has(event.id)||(!event.place&&!event.address&&!hasPoint(event)))continue;
      state.records.push({key:'family:'+event.id,people:[],event:{...event,familyId:family.id}});
    }
    render(false);$('people-title').focus({preventScroll:true});window.scrollTo(0,0);
    announce(t('Файл открыт. Выберите человека или откройте всё древо.','The file is open. Choose a starting person or open the entire tree.'));
  }
  async function importFile(file){
    if(!file)return;
    cancelImport();clearError();
    const job=new AbortController();activeImport=job;updateImportNotice();
    try{
      const model=await window.AtlasGED.readFile(file,{signal:job.signal});
      if(job!==activeImport){model.dispose();return;}
      activeImport=null;updateImportNotice();
      enter(model,file.name,false);
    }catch(e){
      if(job.signal.aborted)return;
      state.importError=e.code||'invalidGedcom';updateImportError();
    }finally{if(job===activeImport){activeImport=null;updateImportNotice();}}
  }
  function updateMapSheet(focus){
    const el=$('map-sheet');if(!el)return;
    el.classList.remove('sheet-left');el.innerHTML=mapSheetContent();el.hidden=!state.mapSheet;
    el.scrollTop=0;
    window.AtlasDraw.icons(el);
    document.querySelector('[data-action="map-list"]').setAttribute('aria-expanded',state.mapSheet==='list');
    if(state.mapSheet){
      const rows=el.querySelectorAll('[data-action="map-group-case"],[data-action="map-case"]');
      const target=typeof focus==='number'?rows[focus]:Array.from(rows).find(row=>row.dataset.value===focus);
      if(target)target.focus();
      else $('map-card-title')?.focus({preventScroll:true});
    }
    map?.updatePinFocus();
  }
  function closeMapSheet(){
    state.mapSheet='';state.mapGroup=null;state.mapReturnList=false;updateMapSheet();
    if(mapOpener?.isConnected)mapOpener.focus({preventScroll:true});
    else $('map-canvas')?.focus({preventScroll:true});
    mapOpener=null;
  }
  function openMarker(keys,opener){
    if(keys.length===1){selectCase(keys[0],false,opener);return;}
    dismissPerson(false);
    mapOpener=opener;state.mapGroup=new Set(keys);state.mapGroupLimit=40;
    state.mapSheet='group';state.mapKey=keys[0];
    updateMapSheet();
    map?.select(state.mapKey,false);
  }
  function syncMapFull(){
    const area=document.querySelector('.map-work'),btn=area?.querySelector('[data-action="map-fullscreen"]');
    const full=Boolean(area&&(document.fullscreenElement===area||area.classList.contains('full-window')));
    for(const element of [$('skip'),$('header'),document.querySelector('.tabs')])if(element)element.inert=full;
    if(!btn)return;
    btn.title=full?t('Выйти из полного экрана','Exit full screen'):t('Карта на весь экран','Full-screen map');
    btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-pressed',full);
  }
  async function toggleMapFull(){
    const area=document.querySelector('.map-work');if(!area)return;
    if(document.fullscreenElement===area)await document.exitFullscreen();
    else if(area.classList.contains('full-window'))area.classList.remove('full-window');
    else{
      try{await area.requestFullscreen();}
      catch{if(area.isConnected)area.classList.add('full-window');}
    }
    syncMapFull();
  }
  document.addEventListener('fullscreenchange',syncMapFull);
  function selectCase(key,locate,opener,fromGroup=false){
    const resolved=state.eventKeys.get(key)||key,rec=state.records.find(r=>r.key===resolved);if(!rec)return;
    dismissPerson(false);
    if(opener&&!opener.closest('#map-sheet'))mapOpener=opener;
    if(!fromGroup)state.mapGroup=null;
    state.mapReturnList=opener?.dataset.action==='map-case';
    state.mapKey=resolved;state.mapSheet='detail';
    if(state.tab!=='map'){state.tab='map';render(false);}
    updateMapSheet();
    if(map)map.select(resolved,locate);else if(locate)state.pendingLocate=resolved;
  }
  let personOpener=null;
  function selectPerson(id,opener){
    if(!byId(id))return;
    const dialog=$('person-card');hideTip();
    if(!dialog.open)personOpener=opener;
    state.person=id;dialog.innerHTML=personCard();
    if(!dialog.open)dialog.showModal();
    setPortrait(byId(id),dialog.querySelector('.person-identity'));
    window.AtlasDraw.icons(dialog);$('person-title').focus({preventScroll:true});
  }
  function dismissPerson(restoreFocus=true){
    const dialog=$('person-card');if(!dialog.open)return;
    const target=personOpener;suppress=target;hideTip();
    dialog.close();dialog.replaceChildren();state.person='';personOpener=null;
    if(restoreFocus&&target?.isConnected)target.focus({preventScroll:true});
  }
  let tipTimer=0,tipOwner=null,suppress=null;
  function hideTip(){
    clearTimeout(tipTimer);tipOwner?.removeAttribute('aria-describedby');tipOwner=null;$('person-tip').hidden=true;
  }
  function showTip(button){
    if(!button||suppress===button||$('person-card').open||$('tree-photo-dialog').open||$('settings').open||button.closest('.is-dragging'))return;
    clearTimeout(tipTimer);if(tipOwner===button&&!$('person-tip').hidden)return;
    tipTimer=setTimeout(()=>{
      if(!button.isConnected||$('person-card').open)return;
      const p=byId(button.dataset.node);if(!p)return;
      const b=p.events.find(e=>e.type==='BIRT'&&e.assertion==='recorded'&&(e.date||e.place));
      const d=p.events.find(e=>e.type==='DEAT'&&e.assertion==='recorded'&&(e.date||e.place));
      const parts=button.dataset.relation?[button.dataset.relation]:[];
      if(p.names.length>1)parts.push(t('Также: ','Also: ')+p.names.slice(1).join(' · '));
      for(const [e,label] of [[b,t('Рождение','Birth')],[d,t('Смерть','Death')]])if(e)parts.push([label,date(e.date),e.place].filter(Boolean).join(' · '));
      hideTip();tipOwner=button;button.setAttribute('aria-describedby','person-tip');
      const tip=$('person-tip');tip.innerHTML=`<strong>${safe(name(p))}</strong>${parts.map(x=>`<span>${safe(x)}</span>`).join('')}`;tip.hidden=false;
      const rect=button.getBoundingClientRect(),box=tip.getBoundingClientRect();
      tip.style.left=Math.max(4,Math.min(innerWidth-box.width-4,rect.left+(rect.width-box.width)/2))+'px';
      tip.style.top=Math.max(4,rect.top>=box.height+5?rect.top-box.height:Math.min(innerHeight-box.height-3,rect.bottom))+'px';
    },180);
  }
  function leaveTip(){
    clearTimeout(tipTimer);tipTimer=setTimeout(()=>{
      if(!$('person-tip').matches(':hover')&&!tipOwner?.matches(':hover,:focus'))hideTip();
    },140);
  }
  document.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const n=e.target.closest('.person-node');if(n)showTip(n);else if(e.target.closest('#person-tip'))clearTimeout(tipTimer);});
  document.addEventListener('pointerout',e=>{const n=e.target.closest('.person-node,#person-tip');if(n&&!n.contains(e.relatedTarget)){if(suppress===n)suppress=null;leaveTip();}});
  document.addEventListener('focusin',e=>{const n=e.target.closest('.person-node');if(n)showTip(n);});
  document.addEventListener('focusout',e=>{if(e.target.closest('.person-node')){suppress=null;leaveTip();}});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!$('person-tip').hidden){suppress=tipOwner;hideTip();e.preventDefault();}
  });
  window.addEventListener('scroll',()=>{if(tipOwner)hideTip();},{passive:true});
  document.addEventListener('click',e=>{
    const summary=e.target.closest('details.material > summary');
    if(summary&&!summary.parentElement.open)openMaterial(summary.parentElement);
    const credit=document.querySelector('.credit-more[open]');
    if(credit&&!credit.contains(e.target))credit.open=false;
    const el=e.target.closest('[data-action]');
    if(!el){
      if(e.target.closest('#tree-viewport'))clearTreeSelection();
      return;
    }
    const a=el.dataset.action,v=el.dataset.value;
    switch(a){
      case 'open': $('file').click();break;
      case 'media-folder': $('media-folder').click();break;
      case 'dismiss-error': clearError();document.querySelector('[data-action="open"]')?.focus();break;
      case 'home': cancelImport();clearModel();clearError();render(false);$('main').focus();window.scrollTo(0,0);break;
      case 'cancel-import': cancelImport(true);break;
      case 'lang': pref.lang=v;render();if($('settings').open)settings();break;
      case 'settings': settings();$('settings').showModal();$('settings').querySelector('button').focus();break;
      case 'close-settings': $('settings').close();document.querySelector('[data-action="settings"]').focus();break;
      case 'theme': pref.theme=v;patchSettings();break;
      case 'font': pref.font=v;patchSettings();break;
      case 'reset': pref={...defaults,lang:pref.lang,onlineMap:pref.onlineMap};patchSettings();break;
      case 'demo': cancelImport();enter(window.AtlasDemo(),'',true);break;
      case 'tab':
        if(!viewingTree()||!['tree','people','map','archive'].includes(v))break;
        if(v!==state.tab){state.query='';state.peopleLimit=36;state.mapSheet='';state.mapGroup=null;state.tab=v;render(false);window.scrollTo(0,0);document.querySelector('[aria-current="page"]')?.focus({preventScroll:true});}
        break;
      case 'toggle-rail': {
        state.railSmall=!state.railSmall;document.documentElement.dataset.rail=state.railSmall?'small':'wide';
        const title=t(state.railSmall?'Развернуть меню':'Свернуть меню',state.railSmall?'Expand menu':'Collapse menu');
        el.title=title;el.setAttribute('aria-label',title);el.setAttribute('aria-expanded',!state.railSmall);break;
      }
      case 'choose-start': state.tab='choose';state.query='';state.peopleLimit=36;render(false);$('people-title').focus();break;
      case 'show-entire': changeTreeMode('all', el.id==='tree-show-entire');break;
      case 'tree-scope':
        if(v==='all'&&state.mode!=='all')changeTreeMode('all');
        if(v==='branch'&&state.mode==='all')changeTreeMode(state.branchMode);
        break;
      case 'tree-clear': clearTreeSearch();break;
      case 'tree-match': updateTreeSearch({step:Number(v)});break;
      case 'tree-zoom': treeCamera?.zoom(Number(v));break;
      case 'tree-fit': treeCamera?.fit();break;
      case 'tree-home': treeCamera?.home();break;
      case 'tree-pan': treeCamera?.pan(v);break;
      case 'tree-photo': hideTip();showTreePhoto(v,el);break;
      case 'close-tree-photo': dismissTreePhoto();break;
      case 'tree-person':
        if(state.treeSelection===v){selectPerson(v,el);break;}
        hideTip();suppress=el;
        updateTreeSelection(v);
        announce(name(byId(v))+'. '+(relatedTreeNodes.size
          ? t('Подсвечены связи с родителями и детьми на схеме.','Links to parents and children in view are highlighted.')
          : t('На схеме нет связей с родителями или детьми этого человека.','This person has no parent or child links in view.'))+' '+
          t('Нажмите ещё раз, чтобы открыть карточку.','Select again to open the card.'));
        break;
      case 'person': case 'map-person': selectPerson(v,el);break;
      case 'close-person': dismissPerson();break;
      case 'root':
        if(!byId(v))break;
        releaseTree(false);
        state.treeQuery=state.treeMatch=state.treeSelection='';
        if(state.mode==='all')state.mode=state.branchMode='branch';
        dismissPerson(false);state.root=v;state.person='';state.tab='tree';state.query='';render(false);$('tree-title').focus({preventScroll:true});window.scrollTo(0,0);
        announce(t('Начало ветви','Starting person')+' · '+name(byId(v)));break;
      case 'map-list':
        if(state.mapSheet==='list')closeMapSheet();else{mapOpener=el;state.mapSheet='list';state.mapGroup=null;updateMapSheet();}break;
      case 'close-map-sheet': closeMapSheet();break;
      case 'map-fullscreen': toggleMapFull();break;
      case 'event': case 'map-case': selectCase(v,true,el);break;
      case 'map-group-case': selectCase(v,false,el,true);break;
      case 'map-group-back': case 'map-list-back':
        state.mapSheet=a==='map-group-back'?'group':'list';state.mapReturnList=false;
        updateMapSheet(state.mapKey);map?.select(state.mapKey,false);break;
      case 'world': map?.world();break;
      case 'fit-events': map?.fitAll();break;
      case 'zoom': map?.zoom(Number(v));break;
      case 'map-pan': map?.pan(v);break;
      case 'more-people': {
        const firstNew=state.peopleLimit;state.peopleLimit+=50;updatePeopleResults(firstNew);break;
      }
      case 'more-places': {
        const firstNew=state.mapLimit;state.mapLimit+=50;updateMapSheet(firstNew);break;
      }
      case 'more-map-group': {
        const firstNew=state.mapGroupLimit;state.mapGroupLimit+=40;updateMapSheet(firstNew);break;
      }
      case 'more-archive': moreMaterials();break;
      case 'more-material-links': {
        const panel=el.closest('.material');
        materialRelated(panel,panel.querySelector('.material-related').children.length);break;
      }
      case 'materials-filter': state.archiveType=v;state.archiveLimit=32;render();break;
    }
  });
  $('person-card').addEventListener('toggle',e=>{
    const panel=e.target;
    if(!panel.matches('details.source-full[open]'))return;
    const box=panel.querySelector('.source-content'), source=state.sourceById.get(panel.dataset.source);
    if(source&&!box.hasChildNodes())box.innerHTML=sourceContents(source);
  },true);
  $('person-card').addEventListener('cancel',e=>{e.preventDefault();dismissPerson();});
  $('tree-photo-dialog').addEventListener('cancel',e=>{e.preventDefault();dismissTreePhoto();});
  $('main').addEventListener('toggle',e=>{
    const panel=e.target;
    if(panel.matches('.map-tools .pan-controls,.credit-more'))map?.updatePinFocus();
    if(!panel.open||!state.model)return;
    if(panel.matches('details.material'))openMaterial(panel);
    if(panel.matches('details.technical')&&!$('raw-record').options.length){
      $('raw-record').innerHTML='<option value="">—</option>'+state.model.records.map((r,i)=>`<option value="${i}">${safe([r.type,r.id].filter(Boolean).join(' · '))}</option>`).join('');
      $('raw-record').value=state.archiveIndex??'';$('raw-preview').textContent=state.model.records[state.archiveIndex]?.raw||'';
    }
  },true);
  document.addEventListener('keydown',e=>{
    const pan=e.target.closest?.('.pan-controls[open]');
    if(e.key==='Escape'&&pan){pan.open=false;pan.querySelector('summary').focus();e.preventDefault();return;}
    if(e.target.id==='tree-search'&&!e.isComposing){
      if(e.key==='Enter'){
        e.preventDefault();updateTreeSearch({step:e.shiftKey?-1:1});
      }else if(e.key==='Escape'&&state.treeQuery){
        e.preventDefault();clearTreeSearch();
      }
    }
    if(e.key==='Escape'&&!e.defaultPrevented&&state.treeSelection&&e.target.closest?.('#tree-viewport')){
      clearTreeSelection();e.preventDefault();return;
    }
    if(e.key!=='Escape'||$('settings').open||$('person-card').open||state.tab!=='map')return;
    const credit=document.querySelector('.credit-more[open]');
    if(credit){credit.open=false;credit.querySelector('summary').focus();e.preventDefault();}
    else if(state.mapSheet){e.preventDefault();closeMapSheet();}
    else if(document.querySelector('.map-work.full-window')){toggleMapFull();e.preventDefault();}
  });
  $('settings').addEventListener('close',()=>document.querySelector('[data-action="settings"]')?.focus());
  document.addEventListener('change',e=>{
    if(e.target.id==='file'){const file=e.target.files[0];e.target.value='';importFile(file);return;}
    if(e.target.matches('[data-online-map]')){
      pref.onlineMap=e.target.checked;theme();
      for(const input of document.querySelectorAll('[data-online-map]'))input.checked=pref.onlineMap;
      map?.setOffline(!pref.onlineMap);return;
    }
    if(e.target.id==='media-folder'&&state.model){
      state.attachedCount=state.model.attachMediaFiles(e.target.files);e.target.value='';
      render();
      if(state.tab==='archive'&&!document.activeElement.closest('.materials-sheet'))$('materials-title').focus({preventScroll:true});
      announce(attachmentStatus());return;
    }
    if(e.target.id==='mode')changeTreeMode(e.target.value);
    if(e.target.id==='depth'){releaseTree(false);state.depth=Number(e.target.value);render();}
    if(e.target.id==='raw-record'){state.archiveIndex=e.target.value===''?null:Number(e.target.value);$('raw-preview').textContent=state.model.records[state.archiveIndex]?.raw||'';}
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='search'&&!e.isComposing){state.query=e.target.value;state.peopleLimit=36;updatePeopleResults();}
    if(e.target.id==='tree-search'){state.treeQuery=e.target.value;updateTreeSearch();}
    const key=e.target.dataset.read;if(!key)return;
    pref[key]=Number(e.target.value);theme();readingOutput(key);
    queueReadingPaint();
  });
  $('main').addEventListener('compositionend',event=>{
    if(event.target.id==='search'&&event.target.value!==state.query){
      state.query=event.target.value;state.peopleLimit=36;updatePeopleResults();
    }
  });
  let dragDepth=0;
  const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
  document.addEventListener('dragenter',e=>{if(fileDrag(e)){e.preventDefault();dragDepth++;document.body.classList.add('drag');}});
  document.addEventListener('dragover',e=>{if(fileDrag(e))e.preventDefault();});
  document.addEventListener('dragleave',e=>{if(fileDrag(e)&&--dragDepth<=0){dragDepth=0;document.body.classList.remove('drag');}});
  document.addEventListener('drop',e=>{if(!fileDrag(e))return;e.preventDefault();dragDepth=0;document.body.classList.remove('drag');importFile(e.dataTransfer.files[0]);});
  window.AtlasDraw.grain();render(false);
  document.fonts?.ready.then(paint);
})();
