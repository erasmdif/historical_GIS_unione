/* Non-destructive window controls for the study panel. No layer removal. */
(() => {
  'use strict';
  const mapHost=document.getElementById('map');
  if(!mapHost)return;
  let current=null,frame=0;
  const getMap=()=>typeof map!=='undefined'&&typeof map.fitBounds==='function'?map:null;
  function getBounds(){
    try{
      const raster=typeof currentGeoLayer!=='undefined'?currentGeoLayer:null;
      const rasterBounds=raster?.getBounds?.();
      if(rasterBounds?.isValid?.())return rasterBounds;
      const study=typeof studyState!=='undefined'?studyState:null;
      const polygonBounds=study?.layer?.getBounds?.();
      if(polygonBounds?.isValid?.())return polygonBounds;
    }catch(error){console.debug('Inquadramento study-panel:',error);}
    return null;
  }
  function fitAvailableSpace(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!current?.panel.isConnected)return;
      const leaflet=getMap(),bounds=getBounds();if(!leaflet||!bounds)return;
      const area=mapHost.getBoundingClientRect();
      if(area.width<40||area.height<40)return;
      let left=24,bottom=24;
      if(current.mode!=='minimized'){
        const panel=current.panel.getBoundingClientRect();
        if(panel.width>area.width*.65){
          // On narrow screens the panel is a bottom sheet: show the raster above.
          bottom=Math.min(area.height*.72,Math.max(24,area.bottom-panel.top+18));
        }else left=Math.min(area.width*.62,Math.max(24,panel.right-area.left+20));
      }else bottom=64; // leave room for the restore button
      leaflet.invalidateSize({pan:false});
      leaflet.fitBounds(bounds,{paddingTopLeft:[left,24],paddingBottomRight:[24,bottom],animate:false});
    });
  }
  function control(label,svg){
    const node=document.createElement('button');node.type='button';node.className='sp-window-control';
    node.title=label;node.setAttribute('aria-label',label);
    node.innerHTML=`<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5">${svg}</svg>`;
    return node;
  }
  function enhance(panel){
    const close=panel.querySelector('.sp-close'),actions=panel.querySelector('.sp-head-actions');
    if(!close||!actions)return null;
    const title=panel.querySelector('.sp-title')?.textContent.trim()||'Mappa storica';
    const minimize=control('Minimizza pannello senza chiudere la mappa','<path d="M3 12h10"/>');
    const resize=control('Riduci pannello','<rect x="3" y="3" width="10" height="10" rx="1"/>');
    const controls=document.createElement('div');controls.className='sp-window-controls';controls.append(minimize,resize);actions.insertBefore(controls,close);
    const restore=document.createElement('button');restore.type='button';restore.className='study-panel-restore';
    restore.id='study-panel-restore';restore.setAttribute('aria-controls','study-panel');restore.setAttribute('aria-label','Riapri pannello: '+title);
    const icon=document.createElement('span');icon.setAttribute('aria-hidden','true');icon.textContent='▣';
    const text=document.createElement('span');text.textContent=title;
    const hint=document.createElement('small');hint.textContent='Apri pannello';restore.append(icon,text,hint);restore.title='Riapri pannello: '+title;
    mapHost.append(restore);
    try{L.DomEvent.disableClickPropagation(restore);L.DomEvent.disableScrollPropagation(restore);}catch(_){}
    const tabs=document.createElement('div');tabs.className='sp-compact-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Sezione del pannello compatto');
    const columns=[...panel.querySelectorAll('.sp-content-panel[data-view-pane="interactive"] .sp-column')];
    const buttons=columns.map((column,index)=>{
      column.id='sp-compact-section-'+index;
      const tab=document.createElement('button');tab.type='button';tab.textContent=column.querySelector('h4')?.textContent||'Sezione '+(index+1);tab.setAttribute('aria-controls',column.id);
      tab.addEventListener('click',()=>selectSection(index));tabs.append(tab);return tab;
    });
    panel.querySelector('.sp-body')?.before(tabs);
    function selectSection(index){columns.forEach((column,i)=>column.classList.toggle('is-compact-visible',i===index));buttons.forEach((tab,i)=>{tab.setAttribute('aria-pressed',String(i===index));});}
    selectSection(0);
    panel.dataset.studyView=panel.querySelector('[data-role="sp-view"].is-active')?.dataset.view||'interactive';
    panel.addEventListener('click',event=>{const view=event.target.closest('[data-role="sp-view"]');if(view)panel.dataset.studyView=view.dataset.view;});
    const state={panel,mode:'full',lastMode:'full',restore};
    function setMode(mode,focus=true){
      if(!['full','compact','reduced','minimized'].includes(mode))return;
      const restoreHadFocus=document.activeElement===restore;
      if(mode==='minimized'&&state.mode!=='minimized')state.lastMode=state.mode;
      state.mode=mode;panel.dataset.windowMode=mode;panel.hidden=mode==='minimized';
      panel.classList.toggle('is-compact',mode==='compact');restore.hidden=mode!=='minimized';
      restore.setAttribute('aria-expanded',String(mode!=='minimized'));
      resize.title=mode==='full'?'Riduci pannello':'Espandi pannello';resize.setAttribute('aria-label',resize.title);resize.setAttribute('aria-pressed',String(mode==='full'));
      resize.innerHTML=mode!=='full'
        ? '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="12" height="12" rx="1"/></svg>'
        : '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="2" width="9" height="9" rx="1"/><path d="M3 5H2v9h9v-1"/></svg>';
      if(focus){if(mode==='minimized')restore.focus();else if(restoreHadFocus)resize.focus();}
      fitAvailableSpace();
    }
    minimize.addEventListener('click',()=>setMode('minimized'));
    resize.addEventListener('click',()=>setMode(state.mode==='full'?'reduced':'full'));
    restore.addEventListener('click',()=>setMode(state.lastMode));
    state.setMode=setMode;
    // Keep the approved compact opening layout. Restoring down from the wide
    // layout uses the tall lateral panel; minimizing is a separate hidden state.
    setMode('compact',false);
    return state;
  }
  function reconcile(){
    const panel=document.getElementById('study-panel');
    if(current?.panel===panel)return;
    current?.restore.remove();current=null;
    if(panel)current=enhance(panel);
    if(current)fitAvailableSpace();
  }
  new MutationObserver(reconcile).observe(mapHost,{childList:true});
  window.addEventListener('maps:geoOverlayChanged',()=>{if(current)fitAvailableSpace();});
  window.addEventListener('resize',()=>{if(current)fitAvailableSpace();});
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(current)fitAvailableSpace();}).observe(mapHost);
  reconcile();
})();
