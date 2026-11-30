'use strict';
(() => {
  const $ = (sel, root=document) => root.querySelector(sel);
  const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));
  const rail = $('#book-rail');
  const toggle = $('#nav-toggle');
  const shade = $('#nav-shade');
  function setRail(open) {
    rail?.classList.toggle('is-open', open);
    toggle?.setAttribute('aria-expanded',String(open));
    if(shade) shade.hidden = !open;
  }
  toggle?.addEventListener('click', () => setRail(!rail?.classList.contains('is-open')));
  shade?.addEventListener('click', () => setRail(false));
  function goTo(selector) {
    if (!selector || !selector.startsWith('#')) return;
    const target = document.getElementById(selector.slice(1));
    if (!target) return;
    target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block:'start'});
    history.replaceState(null, '', `${location.pathname}${location.search}${selector}`);
    setRail(false);
  }
  // Gli anchor mantengono il comportamento nativo (link diretti, cronologia, accesso senza JS).
  document.addEventListener('click', ev => {
    const anchor = ev.target.closest('a[href^="#"]');
    if(anchor){setRail(false);return;}
    const button = ev.target.closest('[data-scroll]');
    if(button){goTo(button.dataset.scroll);}
  });
  // Indice attivo in base alla sezione effettivamente visibile.
  const chapters = $$('.section[id]');
  const links = $$('.chapter-link');
  if('IntersectionObserver' in window) {
    const visible = new Map();
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {if(entry.isIntersecting) visible.set(entry.target.id,entry.boundingClientRect.top); else visible.delete(entry.target.id);});
      const chosen=[...visible.entries()].sort((a,b)=>Math.abs(a[1]-100)-Math.abs(b[1]-100))[0]?.[0];
      if(chosen) links.forEach(a=>{const active=a.getAttribute('href')==='#'+chosen;a.classList.toggle('is-current',active); if(active)a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current');});
    },{rootMargin:'-12% 0px -62% 0px', threshold:0});
    chapters.forEach(section=>observer.observe(section));
  }
  $('#print-page')?.addEventListener('click',()=>window.print());

  // Valori assoluti trascritti dalla diapositiva 17 di Archivissima 2022.
  const pop1951_1981 = [
    ['Castelnuovo R.',5326,8633],['Spilamberto',8042,10307],
    ['Savignano s/P',5468,7461],['Vignola',11374,19668],
    ['Castelvetro',9409,7497],['Guiglia',4998,3031],
    ['Marano s/P',4596,3306],['Zocca',7177,4206]
  ];
  // ISTAT POSAS: residenti stimati al 1° gennaio 2026, provincia 036, righe età 999.
  const pop2026 = [
    ['Castelnuovo Rangone',15116],['Castelvetro di Modena',10960],
    ['Guiglia',4356],['Marano sul Panaro',5319],
    ['Savignano sul Panaro',9591],['Spilamberto',12968],
    ['Vignola',26310],['Zocca',4846]
  ];
  const formatter = new Intl.NumberFormat('it-IT', {useGrouping:'always'});
  const number = value => formatter.format(value);
  const pop = $('#pop-chart');
  if(pop){const max = Math.max(...pop1951_1981.flatMap(x=>x.slice(1)));
    for (const [name,a,b] of pop1951_1981) {
      const row=document.createElement('div');row.className='chart-item';
      const label=document.createElement('strong');label.textContent=name;
      const bars=document.createElement('div');bars.className='bar-rows';
      for(const [value,cls] of [[a,'is-first'],[b,'is-last']]){
        const bar=document.createElement('div');bar.className=`bar ${cls}`;bar.style.width=`${Math.max(6,value/max*100)}%`;bar.title=`${name}: ${number(value)} abitanti (${cls==='is-first'?'1951':'1981'})`;
        const txt=document.createElement('small');txt.textContent=number(value);bar.append(txt);bars.append(bar);
      }row.append(label,bars);pop.append(row);
    }
  }
  const union=$('#union-chart');
  if(union){const max=Math.max(...pop2026.map(x=>x[1]));
    for(const [name,n] of pop2026){const row=document.createElement('div');row.className='union-town';
      const labels=document.createElement('div');labels.className='union-town__line';
      const nameTag=document.createElement('strong');nameTag.textContent=name;const valueTag=document.createElement('span');valueTag.textContent=number(n);
      labels.append(nameTag,valueTag);
      const bar=document.createElement('div');bar.className='union-town__bar';const fill=document.createElement('span');fill.style.width=`${n/max*100}%`;bar.append(fill);
      row.append(labels,bar);union.append(row);
    }
  }
  // Confini amministrativi OSM scaricati una sola volta e conservati nel progetto.
  // Le carte sono inquadramenti attuali: la cronologia dei grafici resta distinta.
  const municipalityNames = {
    'Castelnuovo Rangone':'Castelnuovo',
    'Castelvetro di Modena':'Castelvetro',
    'Marano sul Panaro':'Marano',
    'Savignano sul Panaro':'Savignano'
  };
  const coordsOf = (geometry, out=[]) => {
    if (!geometry) return out;
    const visit = node => {
      if (typeof node[0] === 'number') { out.push(node); return; }
      node.forEach(visit);
    };
    visit(geometry.coordinates);
    return out;
  };
  const centerOf = geometry => {
    const pts=coordsOf(geometry);
    return [(Math.min(...pts.map(p=>p[0]))+Math.max(...pts.map(p=>p[0])))/2,
            (Math.min(...pts.map(p=>p[1]))+Math.max(...pts.map(p=>p[1])))/2];
  };
  const mapError = message => {
    ['territory-silent-map','territory-osm-map'].forEach(id=>{
      const el=document.getElementById(id);
      if(el) el.textContent=message;
    });
  };
  fetch(new URL('../../../data/terre_castelli_confini_osm.geojson',document.baseURI))
    .then(response => {if(!response.ok) throw Error(response.status); return response.json();})
    .then(collection => {
      const all=collection.features;
      const province=all.find(f=>f.properties.name==='Provincia di Modena');
      const towns=all.filter(f=>f!==province);
      if (!province || towns.length!==8) throw Error('Confini incompleti');
      // Carta muta auto-contenuta: proiezione Web Mercator, applicata agli stessi vettori.
      const silent=$('#territory-silent-map'), W=720, H=640, pad=26;
      const merc=([lon,lat])=>[lon*Math.PI/180,Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];
      const extent=coordsOf(province.geometry).map(merc);
      const xs=extent.map(p=>p[0]), ys=extent.map(p=>p[1]);
      const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
      const factor=Math.min((W-2*pad)/(maxX-minX),(H-2*pad)/(maxY-minY));
      const x0=(W-(maxX-minX)*factor)/2, y0=(H-(maxY-minY)*factor)/2;
      const project=p=>{const [x,y]=merc(p);return [x0+(x-minX)*factor,H-y0-(y-minY)*factor];};
      const rings=g=>g.type==='Polygon'?[g.coordinates]:g.coordinates;
      const path=g=>rings(g).map(poly=>poly.map(ring=>ring.map((pt,i)=>{
        const [x,y]=project(pt);
        return (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
      }).join(' ')+'Z').join(' ')).join(' ');
      if(silent) {
        silent.replaceChildren();
        const ns='http://www.w3.org/2000/svg';
        const svg=document.createElementNS(ns,'svg');
        svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
        svg.setAttribute('role','presentation');
        const draw=(g,cls,title)=>{
          const shape=document.createElementNS(ns,'path');
          shape.setAttribute('d',path(g));shape.setAttribute('class',cls);
          const t=document.createElementNS(ns,'title');t.textContent=title;shape.append(t);
          svg.append(shape);
        };
        draw(province.geometry,'territory-map__province','Provincia di Modena');
        towns.forEach(f=>draw(f.geometry,'territory-map__municipality',f.properties.name));
        silent.append(svg);
        const legend=document.createElement('div');
        legend.className='territory-map__caption';
        legend.textContent='PROVINCIA DI MODENA  ·  TERRE DI CASTELLI';
        silent.append(legend);
      }
      const osm=$('#territory-osm-map');
      if(osm && typeof L!=='undefined') {
        osm.replaceChildren();
        const map=L.map(osm,{scrollWheelZoom:false,zoomControl:true,preferCanvas:true});
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
          maxZoom:18, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
        }).addTo(map);
        const outline=L.geoJSON(province,{style:{color:'#795b45',weight:1.5,fill:false,opacity:.78}}).addTo(map);
        const layers=L.geoJSON(towns,{style:()=>({color:'#8f3f28',weight:2.5,fillColor:'#ae5a38',fillOpacity:.27}),
          onEachFeature:(f,layer)=>layer.bindTooltip(f.properties.name,{sticky:true})
        }).addTo(map);
        towns.forEach(f=>{
          const [lon,lat]=centerOf(f.geometry),name=municipalityNames[f.properties.name]||f.properties.name;
          const offsets={'Vignola':[-.012,.003],'Savignano sul Panaro':[.008,-.003]};
          const [dx,dy]=offsets[f.properties.name]||[0,0];
          L.marker([lat+dy,lon+dx],{interactive:false,icon:L.divIcon({className:'territory-map__leaflet-label',html:'<span>'+name+'</span>',iconSize:[100,24],iconAnchor:[50,12]})}).addTo(map);
        });
        map.fitBounds(layers.getBounds().pad(.12),{maxZoom:11});
        // Una carta nascosta prima della visualizzazione può avere dimensioni provvisorie.
        requestAnimationFrame(()=>map.invalidateSize());
        void outline;
      } else if(osm) {
        osm.textContent='La base cartografica non è disponibile. Lo schema dei confini è visibile nella sezione successiva.';
      }
    })
    .catch(()=>mapError('Confini temporaneamente non disponibili. Riprova dopo aver caricato la pagina dal server del sito.'));

  // Lightbox a zoom per i documenti: rotella, doppio clic e trascinamento.
  const lightbox=$('#lightbox'), pic=$('#lightbox-img'), caption=$('#lightbox-caption'), original=$('#lightbox-original');
  const viewport=$('.lightbox-viewport');let src='',scale=1,fit=1,tx=0,ty=0,drag=null;
  const limits=()=>{
    const w=Math.max(0,(pic.naturalWidth*scale-viewport.clientWidth)/2);
    const h=Math.max(0,(pic.naturalHeight*scale-viewport.clientHeight)/2);
    tx=Math.max(-w,Math.min(w,tx));ty=Math.max(-h,Math.min(h,ty));
  };
  const paint=()=>{limits();pic.style.transform=`translate(${tx}px,${ty}px) scale(${scale})`;};
  const reset=()=>{
    if(!pic.naturalWidth||!viewport.clientWidth)return;
    fit=Math.min(viewport.clientWidth*.96/pic.naturalWidth,viewport.clientHeight*.96/pic.naturalHeight);
    scale=fit;tx=0;ty=0;paint();
  };
  const zoom=(multiplier)=>{
    if(!pic.naturalWidth)return;
    scale=Math.max(fit,Math.min(Math.max(4,fit*12),scale*multiplier));
    if(scale===fit){tx=0;ty=0;}paint();
  };
  function close(){if(lightbox)lightbox.hidden=true;document.body.style.overflow='';drag=null;reset();}
  $$('.image-open').forEach(button => button.addEventListener('click',()=>{
    src=button.dataset.image||'';if(!src)return;
    pic.src=new URL(src,document.baseURI).href;
    pic.alt=$('img',button)?.alt||'Riproduzione documentaria';
    caption.textContent=button.dataset.caption||pic.alt;
    lightbox.hidden=false;document.body.style.overflow='hidden';
    if(pic.complete)reset();
    $('#lightbox-close')?.focus();
  }));
  $('#lightbox-close')?.addEventListener('click',close);
  original?.addEventListener('click',()=>{if(src)window.open(new URL(src,document.baseURI).href,'_blank','noopener,noreferrer');});
  lightbox?.addEventListener('click',ev=>{if(ev.target===lightbox)close();});
  pic?.addEventListener('load',()=>{if(!lightbox.hidden)reset();});
  pic?.addEventListener('dragstart',ev=>ev.preventDefault());
  window.addEventListener('resize',()=>{if(!lightbox.hidden)reset();});
  document.addEventListener('keydown',ev=>{if(!lightbox||lightbox.hidden)return;if(ev.key==='Escape'){close();}if(ev.key==='+'||ev.key==='=')zoom(1.25);if(ev.key==='-')zoom(.8);if(ev.key==='0')reset();});
  viewport?.addEventListener('wheel',ev=>{if(lightbox.hidden)return;ev.preventDefault();zoom(ev.deltaY>0?.88:1.14);},{passive:false});
  viewport?.addEventListener('dblclick',()=>{if(!lightbox.hidden)zoom(scale<=fit*1.01?2.5:fit/scale);});
  viewport?.addEventListener('pointerdown',ev=>{if(lightbox.hidden)return;ev.preventDefault();drag={x:ev.clientX,y:ev.clientY,tx,ty};viewport.setPointerCapture(ev.pointerId);});
  viewport?.addEventListener('pointermove',ev=>{if(!drag)return;tx=drag.tx+(ev.clientX-drag.x);ty=drag.ty+(ev.clientY-drag.y);paint();});
  viewport?.addEventListener('pointerup',ev=>{drag=null;if(viewport.hasPointerCapture(ev.pointerId))viewport.releasePointerCapture(ev.pointerId);});
  viewport?.addEventListener('pointercancel',()=>drag=null);
})();
