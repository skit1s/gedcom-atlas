(() => {
  'use strict';
  const tileOrigin='https://tiles.openfreemap.org', detailZoom=4;
  const MAX_LATITUDE=85.0511287798, pinDiameter=44;
  const parsedAssets=new Map(), registrations=new Map();
  let dependencies, tileTemplate;

  function script(url) {
    return new Promise((resolve,reject)=>{
      const element=document.createElement('script');
      element.onload=()=>{element.remove();resolve();};
      element.onerror=()=>{element.remove();reject(new Error('Missing map asset'));};
      element.src=url;document.head.append(element);
    });
  }
  function ready(){
    if(!dependencies)dependencies=Promise.all([window.ol||script('./assets/vendor/ol.js'),
      window.AtlasTileIndex||script('./assets/atlas-base.js')]).catch(error=>{dependencies=null;throw error;});
    return dependencies;
  }
  // Local scripts also work when the page is opened directly from disk.
  window.AtlasTilePack=(id,tiles)=>registrations.set(id,tiles);
  async function packedTile(id,key){
    if(!id)return null;
    let pending=parsedAssets.get(id);
    if(!pending){
      pending=script('./assets/map-data/'+id+'.js').then(()=>{
        const tiles=registrations.get(id);registrations.delete(id);
        if(!tiles)throw Error('Incomplete map asset');
        return tiles;
      }).catch(error=>{parsedAssets.delete(id);throw error;});
    }
    parsedAssets.delete(id);parsedAssets.set(id,pending);
    if(parsedAssets.size>60)parsedAssets.delete(parsedAssets.keys().next().value);
    const encoded=(await pending)[key];if(!encoded)return null;
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    return window.fflate.gunzipSync(bytes).buffer;
  }
  const zoomAt=res=>Math.log2(156543.03392804097/res);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const proj=coord=>ol.proj.fromLonLat([coord[0],clamp(coord[1],-MAX_LATITUDE,MAX_LATITUDE)]);
  const majorRoads=new Set(['motorway','trunk','primary','secondary','tertiary','primary_link','secondary_link','motorway_link','trunk_link']);
  const greenLand=new Set(['wood','grass','forest','park','cemetery','recreation_ground','village_green']);
  function cartography(stage,locale){
    const style=getComputedStyle(stage),v=k=>style.getPropertyValue('--'+k).trim(),paper=document.documentElement.dataset.theme==='paper';
    const c={land:paper?'#f0e8d4':v('land'),water:paper?'#bad3d0':v('sea'),river:paper?'#86adb0':v('shore'),shore:paper?'#99b5af':v('shore'),
      ink:v('ink'),region:paper?'#685d4e':v('soft'),border:paper?'#a08e73':v('rule'),highway:paper?'#ba9263':v('faint'),
      forest:paper?'#d4dfc8':v('deep'),urban:paper?'#e8deca':v('deep'),block:paper?'#d6c6aa':v('deep'),
      road:paper?'#fff9ec':v('surface'),casing:paper?'#ad997b':v('rule'),inkRoad:paper?'#544c40':v('ink'),
      green:v('green'),accent:v('brick')};
    const font=style.fontFamily,fontScale=parseFloat(getComputedStyle(document.documentElement).fontSize)/16,cache=new Map();
    function cached(key,make){if(!cache.has(key))cache.set(key,make());return cache.get(key);}
    const stroke=(color,width,lineDash)=>new ol.style.Stroke({color,width,lineDash,lineCap:'round',lineJoin:'round'});
    const fill=color=>new ol.style.Fill({color});
    const paint=(background,edge,width=0,zIndex=0,dash)=>new ol.style.Style({fill:background?fill(background):undefined,
      stroke:width?stroke(edge,width,dash):undefined,zIndex});
    function lettering(size,color,line,weight){
      return new ol.style.Text({font:weight+' '+Math.round(size*fontScale)+'px '+font,fill:fill(color),stroke:stroke(c.land,3),
        placement:line?'line':'point',repeat:line?400:undefined,overflow:false,maxAngle:.55,padding:[2,3,2,3]});
    }
    function label(kind,text,size,color,rank,line=false,dot=false){
      const s=cached('text/'+kind+'/'+rank,()=>{
        const txt=lettering(size,color,line,rank>=18?620:500);
        if(dot){txt.setOffsetX(6);txt.setTextAlign('left');}
        return new ol.style.Style({text:txt,zIndex:rank,image:dot?new ol.style.Circle({radius:2.3,fill:fill(c.ink),stroke:stroke(c.land,1)}):undefined});
      });
      s.getText().setText(text);return s;
    }
    function overview(f,res){
      const k=f.get('k'),z=zoomAt(res);
      if(z+.08<(f.get('min')||0))return;
      const n=f.get(locale)||f.get('en');
      if(k==='continent')return z<2.65?label(k,n,13,c.ink,28):undefined;
      if(k==='ocean')return z<4.2?label(k,n,12,c.green,14):undefined;
      if(k==='country')return z<=6.3&&n?label(k,n,z<2.5?12:14,c.ink,25):undefined;
      if(k==='region')return z>=4&&z<11&&n?label(k,n,12,c.region,12):undefined;
      if(k==='city'){const big=f.get('p')>=300000;return n?label(big?'capital':'town',n,big?14:12,c.ink,big?21:16,false,true):undefined;}
      return cached('base/'+k,()=>{
        if(k==='land')return paint(c.land,null);
        if(k==='shore')return paint(null,c.shore,.9,2);
        if(k==='lake')return paint(c.water,null,0,3);
        if(k==='river')return paint(null,c.river,1.1,4);
        if(k==='border')return paint(null,c.border,1.35,6);
        if(k==='boundary')return paint(null,c.border,.85,5,[4,3]);
        if(k==='road')return paint(null,c.highway,1,2);
      });
    }
    function detail(f,res){
      const k=f.get('layer'),cls=f.get('class'),z=zoomAt(res),major=majorRoads.has(cls);
      if(k==='place'||k==='water_name'||k==='transportation_name'){
        const n=f.get('name:'+locale)||f.get('name_'+locale)||f.get('name');if(!n)return;
        if(k==='place'){
          if(cls==='country'||cls==='continent')return z<6?label('nation',n,14,c.ink,25):undefined;
          if(cls==='state'||cls==='province')return z<10?label('state',n,13,c.region,17):undefined;
          const city=cls==='city'||cls==='town';
          if(!city&&z<(cls==='village'?7.5:9))return;
          return label(city?'settlement':'district',n,city?14:12,c.ink,city?21:15);
        }
        if(k==='transportation_name'&&z<(major?10:12.2)||k==='water_name'&&z<7.5)return;
        const line=f.getType().includes('Line');
        return label(k+line,n,12,k==='water_name'?c.green:c.inkRoad,18,line);
      }
      const band=Math.floor(z),admin=k==='boundary'?Number(f.get('admin_level')||10):0;
      return cached('detail/'+k+'/'+cls+'/'+admin+'/'+band,()=>{
        switch(k){
          case 'tile_ground':return paint(c.land,null,0,-2);
          case 'water':return paint(c.water,null,0,4);
          case 'waterway':return paint(null,c.river,band>=13?2:1,5);
          case 'park':return paint(c.forest,null,0,2);
          case 'landcover':case 'landuse':return greenLand.has(cls)?paint(c.forest,null,0,1):
            cls==='residential'&&band>=7?paint(c.urban,null,0,0):null;
          case 'building':return band>=14?paint(c.block,c.casing,band>=15?.55:0,6):null;
          case 'boundary':return admin<=(band>=9?10:6)?paint(null,c.border,1,8,[4,3]):null;
          case 'transportation':{
            if(cls==='rail'||cls==='transit')return band>=9?paint(null,c.casing,1,8,[3,2]):null;
            if(cls==='path'||cls==='track')return band>=14?paint(null,c.casing,.9,8,[2,3]):null;
            if(!major&&band<9)return null;
            const main=cls==='motorway'||cls==='trunk',primary=cls==='primary',secondary=cls==='secondary';
            const weight=main?1:primary?.78:secondary?.60:.46;
            if(band<12){
              const width=major?clamp((band-3)*.30*weight,.65,2.6):.65;
              return paint(null,main||primary?c.highway:c.casing,width,main?12:primary?11:9);
            }
            const width=major?clamp((band-6)*.85*weight,1.8,8.5):clamp((band-9)*.48,.9,3.8);
            return [paint(null,c.casing,width+1,10),paint(null,c.road,width,11)];
          }
        }
      });
    }
    return {c,overview,detail,stroke,lettering};
  }

  function mount(stage,{records,locale,selectedKey,view:saved,onSelect,offline=false}){
    const target=stage.querySelector('#map-canvas'),pinLayer=stage.querySelector('.map-pins'),feedback=document.getElementById('map-feedback');
    const overlays=stage.parentElement.querySelectorAll('.map-heading,.map-tools,.map-tools .pan-pad,.map-bottom,.map-credit,.map-sheet,.credit-panel');
    const english=locale==='en',assets=window.AtlasTileIndex,areas=new Set(assets.areas);
    const pending=new Map(),loadingDetails=new Set(),missing=new Map(),decodeQueue=[];
    const tileCache=new Map(),tileCacheLimit=24*1024*1024;
    let catalog, retryCatalogAt=0, tileCacheSize=0;
    let disposed=false,retryTimer=0,retryCount=0,noticeFrame=0,decodeTimer=0,pointerGesture=false,active=selectedKey;
    let colors=cartography(stage,locale),historicalStyle;
    const worldBounds=ol.proj.get('EPSG:3857').getExtent();
    const geoView=new ol.View({center:saved?.center||[0,0],zoom:saved?.zoom??2,minZoom:0,maxZoom:17,
      extent:worldBounds,constrainOnlyCenter:false,smoothExtentConstraint:false,smoothResolutionConstraint:false,
      showFullExtent:true,enableRotation:false,multiWorld:false});
    const layers=['water','waterway','water_name','place','transportation','transportation_name','boundary','park','landuse','landcover'];
    const regionFormat=new ol.format.MVT({layers:layers.filter(k=>k!=='transportation_name')});
    const townFormat=new ol.format.MVT({layers}),streetFormat=new ol.format.MVT({layers:[...layers,'building']});
    const baseFormat=new ol.format.MVT({layers:['overview']});
    const grid=maxZoom=>ol.tilegrid.createXYZ({maxZoom,tileSize:512});
    function notify(value){if(feedback&&feedback.textContent!==value)feedback.textContent=value;}
    function reportFailure(key,extent){
      missing.set(key,{z:Number(key.split('/')[0]),extent});
      if(missing.size>100)missing.delete(missing.keys().next().value);
      queueNotice();
    }
    function queueNotice(){if(!noticeFrame)noticeFrame=requestAnimationFrame(()=>{noticeFrame=0;updateNotice();});}
    function ground(ext){
      const [w,s,e,n]=ext;
      return new ol.render.Feature('Polygon',[w,s,w,n,e,n,e,s,w,s],[10],2,{layer:'tile_ground'});
    }
    function scheduleDecode(){
      if(disposed||decodeTimer||!decodeQueue.length)return;
      const run=()=>{decodeTimer=0;if(disposed)return;decodeQueue.shift()?.();scheduleDecode();};
      decodeTimer=window.requestIdleCallback?window.requestIdleCallback(run,{timeout:100}):setTimeout(run,0);
    }
    const overviewSource=new ol.source.VectorTile({tileGrid:grid(5),format:baseFormat,transition:0,wrapX:false,
      tileUrlFunction:coord=>coord.join('/'),tileLoadFunction:(tile,key)=>tile.setLoader(async(extent,res,projection)=>{
        const [z,x,y]=tile.getTileCoord(),pack=z<3?'world':'area-'+(x>>(z-3))+'-'+(y>>(z-3));
        try{
          const buffer=areas.has(pack)?await packedTile(pack,key):null;
          if(!disposed)tile.setFeatures(buffer?baseFormat.readFeatures(buffer,{extent,featureProjection:projection}):[]);
        }catch{if(!disposed){tile.onError();notify(english?'Part of the offline map is unavailable.':'Не удалось открыть часть офлайн-карты.');}}
      })});
    const overview=new ol.layer.VectorTile({source:overviewSource,style:(f,r)=>colors.overview(f,r),renderMode:'hybrid',
      declutter:'overview',preload:0,renderBuffer:32,cacheSize:80});
    function abortOnline(){
      for(const controller of pending.keys())controller.abort();
      catalog=null;
      retryCatalogAt=0;
    }
    async function mapData(url,limit,ms,detailBounds){
      if(offline||disposed||new URL(url).origin!==tileOrigin)throw Error('Offline');
      const controller=new AbortController();pending.set(controller,detailBounds);
      const timer=setTimeout(()=>controller.abort(),ms);
      try{
        const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
        if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit)throw Error('Map data unavailable');
        const reader=response.body.getReader(),chunks=[];
        let size=0;
        for(;;){
          const {value,done}=await reader.read();
          if(done)break;
          size+=value.length;if(size>limit)throw Error('Map data too large');
          chunks.push(value);
        }
        const bytes=new Uint8Array(size);
        let offset=0;
        for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
        return bytes.buffer;
      }finally{clearTimeout(timer);controller.abort();pending.delete(controller);}
    }
    async function catalogue(){
      if(tileTemplate)return tileTemplate;
      if(Date.now()<retryCatalogAt)throw Error('Catalogue unavailable');
      if(!catalog){
        const request=mapData(tileOrigin+'/planet',512*1024,6500).then(bytes=>{
          const data=JSON.parse(new TextDecoder().decode(bytes));
          const url=Array.isArray(data.tiles)&&data.tiles.find(value=>typeof value==='string'&&value.startsWith(tileOrigin+'/')&&
            ['{z}','{x}','{y}'].every(token=>value.includes(token)));
          if(!url)throw Error('No tile template');
          if(catalog===request)tileTemplate=url;
          return url;
        }).catch(error=>{
          if(catalog===request){catalog=null;retryCatalogAt=Date.now()+15000;}
          throw error;
        });
        catalog=request;
      }
      return catalog;
    }
    async function onlineTile(key,current,extent){
      if(offline||!current())throw Error('Offline');
      const cached=tileCache.get(key);
      if(cached){tileCache.delete(key);tileCache.set(key,cached);return cached;}
      const url=await catalogue();
      if(!current())throw Error('Closed');
      const [z,x,y]=key.split('/');
      return mapData(url.replace('{z}',z).replace('{x}',x).replace('{y}',y),16*1024*1024,8000,{z:Number(z),extent});
    }
    function cacheTile(key,buffer){
      const cached=tileCache.get(key);
      if(cached===buffer)return;
      if(cached)tileCacheSize-=cached.byteLength;
      tileCache.set(key,buffer);tileCacheSize+=buffer.byteLength;
      while(tileCacheSize>tileCacheLimit||tileCache.size>64){
        const oldest=tileCache.keys().next().value;
        tileCacheSize-=tileCache.get(oldest).byteLength;tileCache.delete(oldest);
      }
    }
    let detailGeneration=0;
    function finishDetail(tile,features){
      if(loadingDetails.delete(tile))tile.setFeatures(features);
    }
    function stopDetails(){
      abortOnline();
      decodeQueue.length=0;
      // OpenLayers counts unfinished tiles against its loading limit, even
      // when their source has been replaced by the other map mode.
      for(const tile of loadingDetails)finishDetail(tile,[]);
    }
    function detailSource(){
      const generation=++detailGeneration;
      const current=()=>!disposed&&generation===detailGeneration;
      const source=new ol.source.VectorTile({tileGrid:grid(14),format:streetFormat,wrapX:false,transition:0,
      tileUrlFunction:c=>c.join('/'),tileLoadFunction:(tile,key)=>tile.setLoader(async(extent,res,projection)=>{
        if(!current()){tile.setFeatures([]);return;}
        loadingDetails.add(tile);
        const z=tile.getTileCoord()[0],format=z<9?regionFormat:z<13?townFormat:streetFormat;
        let buffer,complete=true,online=false;
        try{
          if(assets.streets[key])buffer=await packedTile(assets.streets[key],key);
          if(!buffer){buffer=await onlineTile(key,current,extent);online=true;}
        }catch{
          if(!current())return;
          complete=false;
          try{if(assets.partials[key])buffer=await packedTile(assets.partials[key],key);}catch{}
          if(current())reportFailure(key,extent);
        }
        if(!current())return;
        if(!buffer?.byteLength){finishDetail(tile,[]);return;}
        decodeQueue.push(()=>{
          if(!current())return;
          try{
            const features=format.readFeatures(buffer,{extent,featureProjection:projection});
            if(online)cacheTile(key,buffer);
            if(features.length&&complete)features.unshift(ground(extent));
            finishDetail(tile,features);
          }catch{finishDetail(tile,[]);reportFailure(key,extent);}
        });
        scheduleDecode();
      })});
      source.setKey('atlas-detail-'+generation);
      return source;
    }
    const streets=new ol.layer.VectorTile({source:detailSource(),minZoom:detailZoom-.001,style:(f,r)=>colors.detail(f,r),
      renderMode:'hybrid',declutter:'streets',preload:0,renderBuffer:32,cacheSize:80});
    const hist=window.AtlasHistoricalStreet,hasHistory=records.some(r=>r.streetDemo);
    const highlights=new ol.layer.Vector({minZoom:12.5,source:new ol.source.Vector({wrapX:false,features:hasHistory?[
      new ol.Feature(new ol.geom.LineString(hist.geometry.map(proj)))]:[]}),style:()=>{
      if(!historicalStyle){
        const text=colors.lettering(14,colors.c.accent,true,650);text.setText(hist.label[locale]+' · '+hist.year);
        historicalStyle=[new ol.style.Style({stroke:colors.stroke(colors.c.land,6)}),new ol.style.Style({stroke:colors.stroke(colors.c.accent,3),text})];
      }return historicalStyle;
    }});
    const scaleWidth=()=>Math.round(70*parseFloat(getComputedStyle(document.documentElement).fontSize)/16);
    let scalePixels=scaleWidth(),scaleControl=new ol.control.ScaleLine({units:'metric',minWidth:scalePixels});
    const map=new ol.Map({target,view:geoView,layers:[overview,streets,highlights],pixelRatio:Math.min(devicePixelRatio||1,1.5),maxTilesLoading:6,
      controls:[scaleControl],interactions:ol.interaction.defaults.defaults({altShiftDragRotate:false,pinchRotate:false})});
    // The pass-through overlay places buttons in the same wheel and pointer event path as the map.
    map.getOverlayContainer().append(pinLayer);
    map.on('pointerdown',event=>{pointerGesture=event.activePointers?.length>1;});
    map.on('pointerdrag',()=>{pointerGesture=true;});
    target.style.backgroundColor='var(--plate)';
    function paintWater(){
      target.style.backgroundImage='linear-gradient('+colors.c.water+','+colors.c.water+')';
      target.style.backgroundRepeat='no-repeat';
    }
    paintWater();
    const points=records.filter(r=>Math.abs(r.lat)<=MAX_LATITUDE).map(r=>({...r,coord:proj([r.lon,r.lat])}));
    const byKey=new Map(points.map(p=>[p.key,p]));
    const sites=new Map(),buttons=new Map();
    for(const p of points){const id=p.lat+'/'+p.lon;if(!sites.has(id))sites.set(id,{coord:p.coord,items:[]});sites.get(id).items.push(p);}
    const siteIndex=new ol.source.Vector({wrapX:false,features:[...sites.values()].map(site=>new ol.Feature({geometry:new ol.geom.Point(site.coord),site}))});
    let groupsDirty=true,lastView='',lastBucket='',clusterResolution,waterBox='',shown=[];
    function cluster(size,res){
      const extent=ol.extent.buffer(geoView.calculateExtent(size),res*140),cells=new Map(),groups=[];
      const candidates=siteIndex.getFeaturesInExtent(extent).map(f=>f.get('site'));
      // Stable order keeps a pin's identity and keyboard focus as the viewport moves.
      candidates.sort((a,b)=>a.items[0].key.localeCompare(b.items[0].key));
      for(const site of candidates){
        const x=site.coord[0]/res,y=site.coord[1]/res,cx=Math.floor(x/pinDiameter),cy=Math.floor(y/pinDiameter);let group;
        for(let i=-1;i<=1&&!group;i++)for(let j=-1;j<=1&&!group;j++)group=cells.get((cx+i)+'/'+(cy+j))?.find(g=>(g.x-x)**2+(g.y-y)**2<pinDiameter**2);
        if(group){for(const p of site.items)group.items.push(p);continue;}
        group={coord:site.coord,x,y,items:site.items.slice()};groups.push(group);
        const key=cx+'/'+cy;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(group);
      }
      const present=new Set();
      for(const g of groups){
        const id=g.items[0].key;present.add(id);let b=buttons.get(id);
        if(!b){
          b=document.createElement('button');b.type='button';b.className='map-pin';b.append(document.createElement('span'));
          b.setAttribute('aria-controls','map-sheet');
          b.onclick=event=>{
            if(event.detail&&pointerGesture)return;
            onSelect(b.items.map(p=>p.key),b);
          };
          buttons.set(id,b);pinLayer.append(b);
        }
        b.items=g.items;g.button=b;
        const selected=g.items.find(p=>p.key===active),sample=selected||g.items[0],count=String(g.items.length);
        if(b.firstChild.textContent!==count)b.firstChild.textContent=count;
        const title=g.items.length===1?sample.place+' · '+sample.name:
          [g.items.every(p=>p.place===sample.place)?sample.place:'',english?'Events at marker':'События у метки',count].filter(Boolean).join(' · ');
        if(b.title!==title){b.title=title;b.setAttribute('aria-label',title);}
        if(b.getAttribute('aria-pressed')!==String(!!selected))b.setAttribute('aria-pressed',String(!!selected));
      }
      for(const [key,b] of buttons)if(!present.has(key)){
        if(document.activeElement===b)target.focus({preventScroll:true});
        b.remove();buttons.delete(key);
      }
      shown=groups;
    }
    function updatePinFocus(){
      const bounds=stage.getBoundingClientRect();
      const covers=[...overlays].filter(el=>!el.hidden).map(el=>el.getBoundingClientRect());
      const pad=pinDiameter/2;
      for(const {button,pixelX:x,pixelY:y} of shown){
        if(button.hidden)continue;
        const l=Math.max(bounds.left,bounds.left+x-pad),r=Math.min(bounds.right,bounds.left+x+pad);
        const t=Math.max(bounds.top,bounds.top+y-pinDiameter),b=Math.min(bounds.bottom,bounds.top+y);
        const covered=covers.some(rect=>rect.left<=l&&rect.right>=r&&rect.top<=t&&rect.bottom>=b);
        button.tabIndex=covered||r-l<12||b-t<12?-1:0;
        if(button.tabIndex===-1&&document.activeElement===button)target.focus({preventScroll:true});
      }
    }
    function pins(){
      if(disposed)return;const size=map.getSize(),center=geoView.getCenter(),res=geoView.getResolution();
      if(!size||!center||!map.getPixelFromCoordinate(center))return;
      const signature=[...center,res,...size].join('/');
      const settled=!geoView.getInteracting()&&!geoView.getAnimating()&&clusterResolution!==res;
      if(!groupsDirty&&!settled&&signature===lastView)return;
      const bucket=[Math.floor(center[0]/(res*110)),Math.floor(center[1]/(res*110)),Math.round(geoView.getZoom()*4),...size].join('/');
      if(groupsDirty||settled||bucket!==lastBucket){cluster(size,res);groupsDirty=false;lastBucket=bucket;clusterResolution=res;}
      lastView=signature;
      const [west,north]=map.getPixelFromCoordinate([worldBounds[0],worldBounds[3]]);
      const [east,south]=map.getPixelFromCoordinate([worldBounds[2],worldBounds[1]]);
      const edges=[Math.max(0,west),Math.max(0,north),Math.min(size[0],east),Math.min(size[1],south)].map(Math.round);
      if(edges.join('/')!==waterBox){
        target.style.backgroundPosition=edges[0]+'px '+edges[1]+'px';
        target.style.backgroundSize=(edges[2]-edges[0])+'px '+(edges[3]-edges[1])+'px';
        waterBox=edges.join('/');
      }
      for(const g of shown){
        const [x,y]=map.getPixelFromCoordinate(g.coord),position='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-100%)';
        g.pixelX=Math.round(x);g.pixelY=Math.round(y);
        if(g.button.pinPosition!==position){g.button.style.transform=position;g.button.pinPosition=position;}
        const visible=x>-pinDiameter/2&&x<size[0]+pinDiameter/2&&y>0&&y<size[1]+pinDiameter;
        if(!visible&&document.activeElement===g.button)target.focus({preventScroll:true});
        if(g.button.hidden===visible)g.button.hidden=!visible;
      }
      updatePinFocus();
    }
    function world(){
      geoView.fit(worldBounds,{size:map.getSize()});
    }
    function fitAll(){
      if(!points.length){world();return;}
      const size=map.getSize(),small=size[0]<500,extent=ol.extent.boundingExtent([...sites.values()].map(p=>p.coord));
      geoView.fit(extent,{size,padding:small?[70,50,50,32]:[85,85,72,72],maxZoom:sites.size===1&&points.every(p=>p.precision==='street')?15:9});
    }
    function select(key,locate){
      active=key;groupsDirty=true;const point=byKey.get(key),sheet=document.getElementById('map-sheet'),mobile=matchMedia('(max-width:730px)').matches;
      if(point&&locate){
        const size=map.getSize(),box=sheet&&!sheet.hidden?sheet.getBoundingClientRect():{height:0,width:0};
        const padding=mobile?[70,55,Math.min(box.height+42,size[1]*.6),24]:[82,Math.min(box.width+50,size[0]*.46),60,42];
        if(point.streetDemo)geoView.fit(ol.extent.boundingExtent(hist.geometry.map(proj)),{size,padding,maxZoom:15.8});
        else{geoView.setZoom(({street:15.5,locality:10,region:6.5,country:4})[point.precision]||8.5);
          geoView.centerOn(point.coord,size,[(padding[3]+size[0]-padding[1])/2,(padding[0]+size[1]-padding[2])/2]);}
      }else if(point&&sheet&&!sheet.hidden){
        const b=sheet.getBoundingClientRect(),frame=stage.getBoundingClientRect(),px=map.getPixelFromCoordinate(point.coord);
        if(px){const x=px[0]+frame.left,y=px[1]+frame.top-20;
          if(x>=b.left-20&&x<=b.right+20&&y>=b.top-20&&y<=b.bottom+20){
            if(!mobile)sheet.classList.add('sheet-left');else geoView.centerOn(point.coord,map.getSize(),[px[0],Math.max(62,(b.top-frame.top)*.65)]);
          }}
      }
      map.render();
    }
    function reloadDetails(){
      clearTimeout(retryTimer);retryTimer=0;missing.clear();
      const old=streets.getSource(),replacement=detailSource();
      stopDetails();streets.setSource(replacement);old.dispose();
      queueNotice();
    }
    function retry(){
      if(!disposed&&!offline&&missing.size)reloadDetails();
    }
    function setOffline(value){
      if(value===offline)return;
      offline=value;retryCount=0;reloadDetails();
    }
    function updateNotice(){
      if(disposed||!map.getSize())return;
      if(offline){notify(english?'Offline map':'Карта без сети');return;}
      const extent=geoView.calculateExtent(map.getSize()),z=geoView.getZoom();
      const missingHere=z>=detailZoom&&Array.from(missing.values()).some(item=>
        Math.abs(item.z-Math.min(14,z-1))<1.1&&ol.extent.intersects(extent,item.extent));
      if(!missingHere){clearTimeout(retryTimer);retryTimer=0;notify('');return;}
      notify(english?'Street detail unavailable':'Детали улиц недоступны');
      if(!retryTimer&&retryCount<2)retryTimer=setTimeout(()=>{retryCount++;retry();},15000*(retryCount+1));
    }
    map.on('moveend',()=>{
      retryCount=0;
      const requests=[...pending.values()].filter(Boolean),size=map.getSize();
      if(requests.length&&size){
        const zoom=geoView.getZoom(),z=Math.min(14,zoom-1);
        const visible=ol.extent.buffer(geoView.calculateExtent(size),geoView.getResolution()*32);
        // Retire a blocked queue when every outstanding tile is for a different view.
        // A fresh source can request cancelled tiles again if the user returns.
        if(zoom<detailZoom||requests.every(job=>Math.abs(job.z-z)>1.1||!ol.extent.intersects(job.extent,visible)))reloadDetails();
      }
      queueNotice();
    });
    map.on('postrender',pins);
    window.addEventListener('online',retry);
    function refresh(){
      colors=cartography(stage,locale);historicalStyle=null;paintWater();
      const width=scaleWidth();
      if(width!==scalePixels){scalePixels=width;map.removeControl(scaleControl);scaleControl.dispose();
        scaleControl=new ol.control.ScaleLine({units:'metric',minWidth:width});map.addControl(scaleControl);}
      for(const layer of [overview,streets,highlights])layer.changed();
      map.updateSize();
    }
    map.updateSize();if(!saved)fitAll();map.render();queueNotice();
    function pan(direction){
      const step=64*geoView.getResolution(),[x,y]=geoView.getCenter();
      const offset={left:[-step,0],right:[step,0],up:[0,step],down:[0,-step]}[direction];
      if(offset)geoView.setCenter([x+offset[0],y+offset[1]]);
    }
    return {select,world,fitAll,refresh,setOffline,pan,updatePinFocus,zoom:delta=>geoView.setZoom(geoView.getZoom()+delta),
      snapshot:()=>({center:geoView.getCenter().slice(),zoom:geoView.getZoom()}),
      destroy(){disposed=true;clearTimeout(retryTimer);cancelAnimationFrame(noticeFrame);stopDetails();
        if(window.cancelIdleCallback)window.cancelIdleCallback(decodeTimer);else clearTimeout(decodeTimer);
        window.removeEventListener('online',retry);
        for(const b of buttons.values())b.remove();buttons.clear();map.setTarget(undefined);map.dispose();
        for(const layer of [overview,streets,highlights]){layer.getSource().dispose();layer.dispose();}siteIndex.dispose();}
    };
  }
  window.AtlasMap={mount,ready,MAX_LATITUDE};
})();
