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

  // Le serie sono esclusivamente trascrizioni dei valori assoluti della presentazione,
  // diapositive 17 e 19; non sono previsioni né dati demografici aggiornati.
  const pop1951_1981 = [
    ['Castelnuovo R.',5326,8633],['Spilamberto',8042,10307],
    ['Savignano s/P',5468,7461],['Vignola',11374,19668],
    ['Castelvetro',9409,7497],['Guiglia',4998,3031],
    ['Marano s/P',4596,3306],['Zocca',7177,4206]
  ];
  const pop2020 = [
    ['Castelnuovo Rangone',15081],['Castelvetro di Modena',11284],
    ['Guiglia',4003],['Marano sul Panaro',5297],
    ['Savignano sul Panaro',9289],['Spilamberto',12845],
    ['Vignola',25726],['Zocca',4567]
  ];
  const number = value => value.toLocaleString('it-IT');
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
  if(union){const max=Math.max(...pop2020.map(x=>x[1]));
    for(const [name,n] of pop2020){const row=document.createElement('div');row.className='union-town';
      const labels=document.createElement('div');labels.className='union-town__line';
      const nameTag=document.createElement('strong');nameTag.textContent=name;const valueTag=document.createElement('span');valueTag.textContent=number(n);
      labels.append(nameTag,valueTag);
      const bar=document.createElement('div');bar.className='union-town__bar';const fill=document.createElement('span');fill.style.width=`${n/max*100}%`;bar.append(fill);
      row.append(labels,bar);union.append(row);
    }
  }
  // Lightbox a zoom per i documenti: rotella, doppio clic e trascinamento.
  const lightbox=$('#lightbox'), pic=$('#lightbox-img'), caption=$('#lightbox-caption'), original=$('#lightbox-original');
  const viewport=$('.lightbox-viewport');let src='',scale=1,tx=0,ty=0,drag=null;
  const paint=()=>{if(pic)pic.style.transform=`translate(${tx}px,${ty}px) scale(${scale})`;};
  const reset=()=>{scale=1;tx=0;ty=0;paint();};
  function close(){if(lightbox)lightbox.hidden=true;document.body.style.overflow='';drag=null;reset();}
  $$('.image-open').forEach(button => button.addEventListener('click',()=>{
    src=button.dataset.image||'';if(!src)return;
    pic.src=new URL(src,document.baseURI).href;
    pic.alt=$('img',button)?.alt||'Riproduzione documentaria';
    caption.textContent=button.dataset.caption||pic.alt;
    lightbox.hidden=false;document.body.style.overflow='hidden';reset();
    $('#lightbox-close')?.focus();
  }));
  $('#lightbox-close')?.addEventListener('click',close);
  original?.addEventListener('click',()=>{if(src)window.open(new URL(src,document.baseURI).href,'_blank','noopener,noreferrer');});
  lightbox?.addEventListener('click',ev=>{if(ev.target===lightbox)close();});
  document.addEventListener('keydown',ev=>{if(!lightbox||lightbox.hidden)return;if(ev.key==='Escape'){close();}if(ev.key==='+'||ev.key==='='){scale=Math.min(8,scale*1.25);paint();}if(ev.key==='-'){scale=Math.max(1,scale/1.25);paint();}if(ev.key==='0')reset();});
  viewport?.addEventListener('wheel',ev=>{if(lightbox.hidden)return;ev.preventDefault();const next=Math.max(1,Math.min(8,scale*(ev.deltaY>0?.88:1.14)));scale=next;if(scale===1){tx=0;ty=0;}paint();},{passive:false});
  viewport?.addEventListener('dblclick',()=>{scale=scale===1?2.5:1; if(scale===1){tx=0;ty=0;}paint();});
  viewport?.addEventListener('pointerdown',ev=>{if(scale===1)return;drag={x:ev.clientX,y:ev.clientY,tx,ty};viewport.setPointerCapture(ev.pointerId);});
  viewport?.addEventListener('pointermove',ev=>{if(!drag)return;tx=drag.tx+(ev.clientX-drag.x);ty=drag.ty+(ev.clientY-drag.y);paint();});
  viewport?.addEventListener('pointerup',()=>drag=null);
  viewport?.addEventListener('pointercancel',()=>drag=null);
})();
