/* Deep Zoom -> remote original -> local original; Tag, Archives and Gallery. */
(() => {
  'use strict';
  const BASE=window.FULLWIDTH_RESOURCE_BASE||'https://raw.githubusercontent.com/erasmdif/terre_unione_fullw/main/';
  const LOCAL='images/maps/full_width/';
  const config={metadataTimeout:12000,tilesTimeout:45000,imageTimeout:180000};
  const encodePath=s=>String(s).split('/').map(encodeURIComponent).join('/');
  let manifestPromise,libraryPromise;
  const mounts=new Set();
  function paths(value){
    if(!value)return null;
    let url;try{url=new URL(value,document.baseURI);}catch(_){return null;}
    const root=new URL(LOCAL,document.baseURI);let file;
    if(url.href.startsWith(BASE))file=url.pathname.slice(new URL(BASE).pathname.length);
    else if(url.origin===root.origin&&url.pathname.startsWith(root.pathname))file=url.pathname.slice(root.pathname.length);
    else return null;
    try{file=decodeURIComponent(file);}catch(_){return null;}
    if(!file||file.split('/').includes('..')||file.startsWith('deepzoom/'))return null;
    return {remote:BASE+encodePath(file),local:new URL(LOCAL+encodePath(file),document.baseURI).href,code:file.split('/').at(-1).replace(/\.[^.]+$/,'')};
  }
  const primary=value=>paths(value)?.remote||value;
  async function fetchText(url){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),config.metadataTimeout);
    try{const r=await fetch(url,{signal:controller.signal,cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);return await r.text();}
    finally{clearTimeout(timer);}
  }
  function library(){
    if(window.OpenSeadragon)return Promise.resolve(window.OpenSeadragon);
    if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script'),timer=setTimeout(()=>reject(Error('Timeout OpenSeadragon')),config.metadataTimeout);
      script.src='https://cdn.jsdelivr.net/npm/openseadragon@6.1.1/build/openseadragon/openseadragon.min.js';
      script.onload=()=>{clearTimeout(timer);window.OpenSeadragon?resolve(window.OpenSeadragon):reject(Error('OpenSeadragon assente'));};
      script.onerror=()=>{clearTimeout(timer);reject(Error('OpenSeadragon non disponibile'));};document.head.append(script);
    });return libraryPromise;
  }
  async function tileInfo(code){
    if(!manifestPromise)manifestPromise=fetchText(BASE+'manifest.json').then(JSON.parse).catch(()=>({maps:{}}));
    const entry=(await manifestPromise).maps?.[code];if(!entry?.dzi)return null;
    const url=new URL(encodePath(entry.dzi),BASE);
    if(!url.href.startsWith(BASE+'deepzoom/'))throw Error('Percorso DZI non valido');
    const xml=new DOMParser().parseFromString(await fetchText(url.href),'application/xml');
    const root=xml.documentElement,size=xml.getElementsByTagNameNS('*','Size')[0];
    const width=Number(size?.getAttribute('Width')),height=Number(size?.getAttribute('Height')),
      tileSize=Number(root.getAttribute('TileSize')),overlap=Number(root.getAttribute('Overlap')),format=root.getAttribute('Format');
    if(![width,height,tileSize,overlap].every(Number.isFinite)||!(width>0&&height>0&&tileSize>0&&overlap>=0)||!['jpg','jpeg','png','webp'].includes(format))throw Error('DZI non valido');
    const tiles=url.href.replace(/\.dzi$/i,'_files/');
    return {width,height,tileSize,format,tiles,source:{Image:{xmlns:'http://schemas.microsoft.com/deepzoom/2008',Url:tiles,Format:format,TileSize:tileSize,Overlap:overlap,Size:{Width:width,Height:height}}}};
  }
  function imageLoad(image,url){return new Promise((resolve,reject)=>{
    image.dataset.fwManaged='true';image.crossOrigin='anonymous';
    const done=()=>{cleanup();resolve(image);};
    const fail=()=>{cleanup();image.removeAttribute('src');reject(Error('Immagine non disponibile: '+url));};
    const timer=setTimeout(fail,config.imageTimeout);
    function cleanup(){clearTimeout(timer);image.removeEventListener('load',done);image.removeEventListener('error',fail);}
    image.addEventListener('load',done);image.addEventListener('error',fail);image.src=url;
  });}
  async function load(image,value,onStatus=()=>{}){
    const pair=paths(value),urls=pair?[pair.remote,pair.local]:[value];let error;
    for(let i=0;i<urls.length;i++){
      onStatus('loading',i?'Apertura della copia locale…':'Apertura dell’immagine completa dalla repository…');
      try{return await imageLoad(image,urls[i]);}catch(e){error=e;}
    }throw error;
  }
  const css=document.createElement('style');css.textContent=`
    .fw-stage{position:relative;min-height:320px;width:100%;height:100%;background:#eee9df;isolation:isolate}
    .fw-canvas{position:absolute;inset:0}.fw-loading{position:absolute;inset:0;display:grid;place-items:center;z-index:20;pointer-events:none;background:#f4efe5bd}
    .fw-loading[hidden]{display:none}.fw-loading-card{display:flex;align-items:center;gap:14px;padding:20px 24px;border-radius:14px;background:#fffaf4;color:#24323d;box-shadow:0 6px 26px #0002;font:15px/1.5 system-ui;max-width:85%}
    .fw-spinner{width:26px;height:26px;flex-shrink:0;border:3px solid #d6c6b7;border-top-color:#994d32;border-radius:50%;animation:fw-spin .8s linear infinite}
    @keyframes fw-spin{to{transform:rotate(360deg)}}.fw-stage>img{display:block;width:100%;height:100%;object-fit:contain}
    .fw-stage[data-fw-status="error"] .fw-spinner{animation:none;border-color:#a44c37}
    .fw-modal{position:fixed;inset:0;z-index:15000;background:#17232be8;padding:65px 4vw 4vh;display:flex;flex-direction:column}
    .fw-modal>button{position:absolute;right:4vw;top:15px;border:1px solid #fff8;background:#24323d;color:white;border-radius:8px;padding:10px 18px;font:16px system-ui;cursor:pointer}
    .fw-modal .fw-stage{flex:1;min-height:0}.fw-inline{height:clamp(320px,58vh,650px)}
  `;document.head.append(css);

  async function mount(host,value,options={}){
    const pair=paths(value),code=options.code||pair?.code;
    const state={viewer:null,image:null,width:0,height:0,mode:'loading',pins:[],destroyed:false};
    host.classList.add('fw-stage');
    const canvas=document.createElement('div');canvas.className='fw-canvas';
    const loading=document.createElement('div');loading.className='fw-loading';loading.setAttribute('role','status');loading.setAttribute('aria-live','polite');
    loading.innerHTML='<div class="fw-loading-card"><span class="fw-spinner" aria-hidden="true"></span><span></span></div>';
    host.replaceChildren(canvas,loading);
    const status=(mode,text='')=>{
      if(state.destroyed)return;
      loading.hidden=mode==='hidden'||options.externalLoader===true;host.setAttribute('aria-busy',String(mode==='loading'));host.dataset.fwStatus=mode;
      loading.querySelector('.fw-loading-card>span:last-child').textContent=text;options.onStatus?.(mode,text);
    };
    state.destroy=()=>{
      if(state.destroyed)return;
      state.destroyed=true;clearTimeout(firstTimer);
      if(pending){pending=false;rejectFirst(Error('Visualizzatore chiuso'));}
      state.pins.forEach(pin=>pin.tracker?.destroy());state.viewer?.destroy();mounts.delete(state);
    };mounts.add(state);
    function location(pin){const x=Number(pin.x),y=Number(pin.y);return state.viewer.world.getItemAt(0).imageToViewportCoordinates(x>=0&&x<=1?x*state.width:x,y>=0&&y<=1?y*state.height:y);}
    function add(pin){
      pin.element.style.left='';pin.element.style.top='';
      state.viewer.addOverlay({element:pin.element,location:location(pin),placement:window.OpenSeadragon.Placement.CENTER,checkResize:false});
      if(!pin.tracker){
        pin.tracker=new window.OpenSeadragon.MouseTracker({element:pin.element,clickHandler:event=>{
          event.preventDefaultAction=true;if(event.quick)pin.element.click();
        }});pin.tracker.setTracking(true);
      }
    }
    state.addPin=(element,x,y)=>{const pin={element,x,y};state.pins.push(pin);add(pin);};
    state.focus=(x,y)=>{if(state.viewer?.world.getItemCount())state.viewer.viewport.panTo(location({x,y}));};
    state.fit=()=>state.viewer?.viewport.goHome(true);
    let pending=false,resolveFirst,rejectFirst,firstTimer,fallbackRunning=false,originalMode=false;
    function open(source){return new Promise((resolve,reject)=>{
      pending=true;resolveFirst=resolve;rejectFirst=reject;
      firstTimer=setTimeout(()=>{if(pending){pending=false;reject(Error('Timeout tessere'));}},config.tilesTimeout);
      state.viewer.open(source);
    });}
    async function original(){
      if(state.destroyed)throw Error('Visualizzatore chiuso');
      originalMode=true;state.viewer?.close();const image=new Image();await load(image,value,status);
      if(state.destroyed)throw Error('Visualizzatore chiuso');
      state.image=image;state.width=image.naturalWidth;state.height=image.naturalHeight;state.mode='original';
      if(state.viewer){status('loading','Preparazione dell’immagine completa…');await open({type:'image',url:image.src,buildPyramid:false});}
      else{canvas.remove();host.prepend(image);status('hidden');}
      options.onPreview?.(image);
    }
    function failed(error){
      if(state.destroyed)return;
      if(pending){pending=false;clearTimeout(firstTimer);rejectFirst(error);}
      else if(!originalMode&&!fallbackRunning){fallbackRunning=true;original().catch(e=>status('error',e.message)).finally(()=>{fallbackRunning=false;});}
      else if(originalMode&&!fallbackRunning)status('error',error.message);
    }
    try{
      status('loading','Ricerca della versione a tessere…');
      let OSD;try{OSD=await library();}catch(e){console.warn(e);}
      if(OSD){
        try{
          state.viewer=OSD({element:canvas,showNavigationControl:false,showNavigator:false,crossOriginPolicy:'Anonymous',maxZoomPixelRatio:4,timeout:config.tilesTimeout,maxImageCacheCount:100,imageLoaderLimit:6,blendTime:.15});
        }catch(error){console.warn('Renderer non disponibile:',error);await original();return state;}
        state.viewer.addHandler('open-failed',event=>failed(Error(event.message||'Sorgente non disponibile')));
        state.viewer.addHandler('tile-load-failed',()=>failed(Error('Tessere non disponibili: tentativo con immagine completa.')));
        state.viewer.addHandler('open',()=>{
          const item=state.viewer.world.getItemAt(0);state.pins.forEach(add);let slow,drawn=false;
          const check=()=>{
            if(state.destroyed||state.viewer.world.getItemAt(0)!==item)return;
            clearTimeout(slow);
            if(drawn&&item.getFullyLoaded()){
              status('hidden');if(pending){pending=false;clearTimeout(firstTimer);resolveFirst();}
            }else slow=setTimeout(()=>status('loading','Caricamento dei dettagli della mappa…'),350);
          };item.addHandler('fully-loaded-change',check);
          // update-viewport works with Canvas AND WebGL. tile-drawn is not
          // emitted by WebGLDrawer and would leave the first-load gate pending.
          const updated=()=>{
            if(state.destroyed||state.viewer.world.getItemAt(0)!==item){
              state.viewer.removeHandler('update-viewport',updated);return;
            }
            drawn=true;check();
          };
          state.viewer.addHandler('update-viewport',updated);check();
        });
        let info;try{info=code?await tileInfo(code):null;}catch(e){console.warn('Deep Zoom:',e.message);}
        if(info){
          state.width=info.width;state.height=info.height;state.mode='tiles';status('loading','Caricamento delle tessere visibili…');
          try{
            await open(info.source);
            const level=Math.min(Math.ceil(Math.log2(Math.max(info.width,info.height))),Math.floor(Math.log2(info.tileSize)));
            const preview=new Image();imageLoad(preview,info.tiles+level+'/0_0.'+info.format).then(()=>{state.image=preview;options.onPreview?.(preview);}).catch(()=>{});
          }catch(e){console.warn(e);await original();}
        }else await original();
      }else await original();
      return state;
    }catch(error){status('error','Impossibile caricare tessere, originale remoto o copia locale.');state.destroy();throw error;}
  }
  function modal(value){
    const shell=document.createElement('div');shell.className='fw-modal';shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');shell.setAttribute('aria-label','Mappa ad alta risoluzione');
    const close=document.createElement('button');close.type='button';close.textContent='Chiudi ×';const host=document.createElement('div');shell.append(close,host);document.body.append(shell);
    const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow='hidden';let media,closed=false;
    const finish=()=>{closed=true;media?.destroy();shell.remove();document.body.style.overflow=overflow;document.removeEventListener('keydown',keys);previous?.focus();};
    const keys=event=>{if(event.key==='Escape')finish();};close.addEventListener('click',finish);document.addEventListener('keydown',keys);close.focus();
    mount(host,value).then(m=>{media=m;if(closed)media.destroy();}).catch(console.warn);
  }
  async function openOriginal(value){
    const popup=window.open('about:blank','_blank');
    if(!popup)return;
    popup.opener=null;popup.document.title='Caricamento originale';
    const style=popup.document.createElement('style');style.textContent=css.textContent;popup.document.head.append(style);
    const host=popup.document.createElement('div');host.className='fw-stage';host.style.height='100vh';
    host.innerHTML='<div class="fw-loading"><div class="fw-loading-card"><span class="fw-spinner" aria-hidden="true"></span><span>Caricamento originale…</span></div></div>';
    popup.document.body.style.margin='0';popup.document.body.append(host);
    try{
      const image=await load(new Image(),value,(_mode,text)=>{if(!popup.closed)host.querySelector('.fw-loading-card>span:last-child').textContent=text;});
      if(!popup.closed)popup.location.replace(image.src);
    }catch(error){if(!popup.closed){host.dataset.fwStatus='error';host.querySelector('.fw-loading-card>span:last-child').textContent='Originale remoto e copia locale non disponibili.';}}
  }
  document.addEventListener('click',event=>{
    const node=event.target.closest?.('a[href], [data-lightbox-src], [data-zoom-src]');
    const value=node?.dataset.lightboxSrc||node?.dataset.zoomSrc||node?.getAttribute('href');
    if(!paths(value)||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||node.hasAttribute('download'))return;
    event.preventDefault();event.stopImmediatePropagation();modal(value);
  },true);
  function enhance(image){
    if(!(image instanceof HTMLImageElement)||image.dataset.fwManaged||image.id==='raster-img'||!paths(image.getAttribute('src'))||image.closest('.fw-stage'))return;
    const value=image.src,wrapper=document.createElement('div'),parent=image.parentElement;wrapper.className='fw-inline';
    image.dataset.fwManaged='true';image.removeAttribute('src');image.replaceWith(wrapper);
    mount(wrapper,value).then(()=>parent?.classList.remove('is-loading')).catch(()=>{parent?.classList.remove('is-loading');parent?.classList.add('has-error');});
  }
  const observer=new MutationObserver(records=>{
    for(const r of records){if(r.type==='attributes')enhance(r.target);for(const n of r.addedNodes||[])if(n.nodeType===1){enhance(n);n.querySelectorAll?.('img').forEach(enhance);}}
    for(const s of mounts)if(s.viewer&&!s.destroyed&&!s.viewer.element.isConnected)s.destroy();
  });observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});document.querySelectorAll('img').forEach(enhance);
  window.FullWidthResources={baseURL:BASE,paths,primary,load,mount,tileInfo,config,openOriginal};
})();
