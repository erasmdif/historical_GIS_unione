/* Population charts and maps. No invented historical subdivision boundaries. */
(() => {
  'use strict';
  const ROOT = '../../../';
  const fmt = new Intl.NumberFormat('it-IT');
  const colors = ['#7750a0','#b44742','#357b83','#b0792c','#477b49','#a04f7d',
    '#5273a1','#a25f30','#797b31','#65669c','#a43d60','#347c65'];
  const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const key = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const id = feature => String(feature.properties.id);
  const geometryOK = feature => !!feature?.geometry?.coordinates?.length;
  const request = async path => {
    const response = await fetch(ROOT + path);
    if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
    return response.json();
  };
  const titleBar = (host, heading, button) => {
    const bar = document.createElement('div'); bar.className = 'population-view-heading';
    heading.before(bar); bar.append(heading, button);
  };
  function button(label, icon) {
    const node = document.createElement('button'); node.type = 'button'; node.className = 'population-view-toggle';
    node.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i><span>${label}</span>`;
    return node;
  }
  function barRow(name, value, denominator) {
    return `<span>${esc(name)}</span><span class="period-bars__track" aria-hidden="true"><span style="width:${Math.min(100, value / denominator * 100)}%"></span></span><strong>${fmt.format(value)} <small>ab.</small></strong>`;
  }
  function renderAccordion(host, groups) {
    const list = host.querySelector('.period-bars'); if (!list) return;
    list.classList.add('period-bars--nested');
    const maximum = Math.max(...groups.map(group => group.total));
    list.innerHTML = groups.map((group, index) => {
      const sum = group.children.reduce((total, row) => total + row[1], 0);
      const discrepancy = sum === group.total ? '' : `<p class="population-warning">La fonte dichiara ${fmt.format(group.total)} abitanti; le righe interne sommano ${fmt.format(sum)}. I valori non sono stati corretti artificialmente.</p>`;
      return `<li style="--population-color:${colors[index % colors.length]}"><details class="population-accordion"><summary><span class="population-accordion__icon" aria-hidden="true"><i class="bi bi-plus-lg"></i></span><span class="population-accordion__row">${barRow(group.name,group.total,maximum)}</span></summary><div class="population-accordion__body"><p class="micro-note">Barre interne: percentuale del totale dichiarato della giurisdizione (${fmt.format(group.total)} ab.).</p><ul class="period-bars">${group.children.map(([name,value]) => `<li>${barRow(name,value,group.total)}</li>`).join('')}</ul>${group.note ? `<p class="micro-note">${esc(group.note)}</p>` : ''}${discrepancy}<a class="source-ref" href="${ROOT}documents/info/presentazione_archivissima_2022.pdf#page=${group.page}" target="_blank" rel="noopener">Consulta la diapositiva ${group.page}</a></div></details></li>`;
    }).join('');
  }

  const numberOf = text => Number(String(text).replace(/[^0-9]/g,''));
  function chartRows(host) {
    return [...host.querySelectorAll(':scope > .period-bars > li')].map(row => ({
      name: row.querySelector('span')?.textContent.trim(),
      value: numberOf(row.querySelector('strong')?.textContent)
    }));
  }
  const municipalityAliases = {
    castelnuovo:'Castelnuovo Rangone',castelnuovor:'Castelnuovo Rangone',
    castelvetro:'Castelvetro di Modena',marano:'Marano sul Panaro',maranosp:'Marano sul Panaro',
    savignano:'Savignano sul Panaro',savignanosp:'Savignano sul Panaro'
  };
  const townKey = name => key(municipalityAliases[key(name)] || name);
  function populationEntries(host, kind, features, towns, groups) {
    const byId = new Map(features.map(feature => [id(feature),feature]));
    if (kind === '1788') {
      return groups.flatMap((group,index) => group.children.map(([name,value,location]) => ({
        name, value, denominator: group.total, group: group.name, color: colors[index % colors.length],
        feature: group.children.length === 1 ? byId.get(String(group.id)) : null,
        locator: location ? byId.get(`austro_estense_1847:${location}`) : null,
        note: group.children.length === 1 ? 'Giurisdizione del 1790; popolazione del 1788.' : 'Posizione indicativa ricavata dalla sezione del 1847: NON è il confine della comunità nel 1788.'
      })));
    }
    if (kind === '1805' || kind === '1847') {
      const rows = chartRows(host);
      const candidates = features.filter(feature => feature.properties.anno === Number(kind)
        && feature.properties.livello === (kind === '1805' ? 'comune' : 'sezione'));
      const selected = kind === '1805' ? candidates : candidates.filter(feature => {
        const n = key(feature.properties.nome);
        return rows.some(row => key(row.name) === n) || id(feature) === 'austro_estense_1847:301';
      });
      const groupKeys = [...new Set(selected.map(feature => feature.properties.parent_id))];
      return selected.map(feature => {
        const p = feature.properties;
        const value = p[`popolazione_${kind}`];
        const denominator = selected.filter(f => f.properties.parent_id === p.parent_id)
          .reduce((sum,f) => sum + (f.properties[`popolazione_${kind}`] || 0),0);
        return {name:p.nome,value,denominator,group:byId.get(String(p.parent_id))?.properties.nome || '',
          color:colors[groupKeys.indexOf(p.parent_id) % colors.length],feature,
          note:kind === '1847' && id(feature) === 'austro_estense_1847:301'
            ? 'Geometria unica per S. Adriano e S. Giovanni Battista: 1.120 + 1.382 = 2.502 ab.'
            : 'Confine ricostruito nel dataset storico; non è un rilievo catastale originale.'};
      }).filter(entry => Number.isFinite(entry.value));
    }
    let rows;
    if (kind === '1951') {
      rows = [...host.querySelectorAll('.chart-item')].map(row => ({
        name:row.querySelector('strong').textContent,
        value:numberOf(row.querySelector('.is-first small').textContent),
        value1981:numberOf(row.querySelector('.is-last small').textContent)
      }));
    } else if (kind === '2026') {
      rows = [...host.querySelectorAll('.union-town')].map(row => ({
        name:row.querySelector('strong').textContent,value:numberOf(row.querySelector('.union-town__line span').textContent)
      }));
    } else rows = chartRows(host);
    const maximum = Math.max(...rows.map(row => row.value));
    return rows.map((row,index) => ({...row,denominator:maximum,group:row.name,color:colors[index % colors.length],
      feature:towns.find(feature => townKey(feature.properties.name) === townKey(row.name)),
      note:kind === '2026' ? 'Confini comunali attuali.' : 'Confini attuali usati solo per localizzare i dati: non ricostruiscono quelli dell’anno del grafico.'}));
  }

  function installMap(host, heading, charts, kind, data) {
    if (!host || !heading || !charts.length) return;
    const toggle = button('Mappa','bi-map'); toggle.setAttribute('aria-expanded','false');
    titleBar(host,heading,toggle);
    const panel = document.createElement('div'); panel.className = 'population-map-panel'; panel.hidden = true;
    const uniqueId = `population-map-${kind}`;
    panel.id = uniqueId; toggle.setAttribute('aria-controls', uniqueId);
    const notes = {
      '1788':'Tinte diverse per giurisdizione; intensità = quota di abitanti sul totale dichiarato. Per le comunità senza confini del 1788 si usano simboli su posizioni indicative delle sezioni del 1847, non poligoni retrodatati. Le località senza riferimento geometrico sono elencate sotto.',
      '1805':'Colore = cantone. Intensità = quota di abitanti fra i comuni del cantone rappresentati nel grafico, non popolazione dell’intero cantone e non abitanti/km².',
      '1847':'Colore = comunità. Intensità = quota di abitanti fra le sezioni rappresentate nel grafico. Le parrocchie di Spilamberto non separabili geometricamente sono accorpate.',
      '1859':'Valori del 1859 localizzati sui comuni attuali: i confini sono solo orientativi. Intensità relativa al massimo del grafico, non densità per km².',
      '1951':'Confronto 1951/1981 su confini comunali attuali, solo orientativi. Intensità relativa al massimo dell’anno selezionato, non densità per km².',
      '2026':'Residenti stimati al 1° gennaio 2026. Intensità relativa al massimo fra gli otto comuni, non densità per km².'
    };
    panel.innerHTML = `${kind === '1951' ? '<label class="population-year">Anno <select aria-label="Anno della popolazione"><option value="1951">1951</option><option value="1981">1981</option></select></label>' : ''}<div class="population-map" role="region" aria-label="Distribuzione della popolazione ${kind}" tabindex="0"></div><p class="micro-note">${notes[kind]}</p><div class="population-map-legend"></div><p class="population-map-missing micro-note"></p>`;
    charts.at(-1).after(panel);
    const entries = populationEntries(host,kind,data.features,data.towns,data.groups);
    let map, layers;
    function draw() {
      layers.clearLayers();
      const year = panel.querySelector('select')?.value;
      const maximum = Math.max(...entries.map(entry => year === '1981' ? entry.value1981 : entry.value));
      const missing = [];
      if (kind === '1788') {
        for (const group of data.groups) {
          const feature = data.features.find(f => id(f) === String(group.id));
          if (geometryOK(feature)) L.geoJSON(feature,{style:{color:colors[data.groups.indexOf(group)],weight:2,dashArray:'6 5',fill:false}}).addTo(layers);
        }
      }
      for (const entry of entries) {
        const value = year === '1981' ? entry.value1981 : entry.value;
        const ratio = value / (kind === '1951' ? maximum : entry.denominator);
        const style = {color:entry.color,weight:1.6,fillColor:entry.color,fillOpacity:.16+.74*Math.min(1,ratio)};
        let layer;
        if (geometryOK(entry.feature)) layer = L.geoJSON(entry.feature,{style});
        else if (geometryOK(entry.locator)) {
          const center = L.geoJSON(entry.locator).getBounds().getCenter();
          layer = L.circleMarker(center,{...style,radius:5+13*Math.sqrt(Math.max(0,ratio))});
        } else { missing.push(`${entry.name} (${fmt.format(value)} ab.)`); continue; }
        layer.bindTooltip(`${esc(entry.name)} · ${fmt.format(value)} ab.`,{sticky:true});
        layer.bindPopup(`<strong>${esc(entry.name)}</strong><br>${esc(entry.group)}<br><b>${fmt.format(value)} abitanti</b><p>${esc(entry.note)}</p>`);
        layer.addTo(layers);
      }
      const bounds = layers.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds,{padding:[22,22],maxZoom:12});
      const legend = [...new Map(entries.map(entry => [entry.group,entry])).values()];
      panel.querySelector('.population-map-legend').innerHTML = legend.map(entry => `<span><i style="background:${entry.color}"></i>${esc(entry.group)}</span>`).join('');
      panel.querySelector('.population-map-missing').textContent = missing.length ? `Senza una geometria/localizzazione utilizzabile: ${missing.join('; ')}.` : '';
    }
    toggle.addEventListener('click',() => {
      const show = panel.hidden; panel.hidden = !show;
      charts.forEach(chart => { chart.hidden = show; });
      toggle.setAttribute('aria-expanded',String(show));
      toggle.innerHTML = show ? '<i class="bi bi-bar-chart" aria-hidden="true"></i><span>Grafico</span>' : '<i class="bi bi-map" aria-hidden="true"></i><span>Mappa</span>';
      if (!show) return;
      if (typeof L === 'undefined') { panel.querySelector('.population-map').textContent = 'Libreria cartografica non disponibile.'; return; }
      if (!map) {
        map = L.map(panel.querySelector('.population-map'),{scrollWheelZoom:false,attributionControl:false});
        layers = L.featureGroup().addTo(map);
        panel.querySelector('select')?.addEventListener('change',draw);
      }
      requestAnimationFrame(() => { map.invalidateSize(); draw(); });
    });
  }

  function overview(host, data) {
    if (!host) return;
    // Clip the historic colors against actual modern municipal polygons. A
    // modern town can cross multiple jurisdictions: no forced one-to-one match.
    const areas = data.groups.map((group,index) => ({group,index,feature:data.features.find(f => id(f) === String(group.id))})).filter(row => geometryOK(row.feature));
    const pts = [];
    function visit(node) { if (typeof node[0] === 'number') pts.push(node); else node.forEach(visit); }
    areas.forEach(row => visit(row.feature.geometry.coordinates)); data.towns.forEach(f => visit(f.geometry.coordinates));
    const lat0 = pts.reduce((sum,p) => sum+p[1],0)/pts.length, factor = Math.cos(lat0*Math.PI/180);
    const xs=pts.map(p=>p[0]*factor), ys=pts.map(p=>p[1]);
    const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
    const width=760,height=650,pad=30, scale=Math.min((width-2*pad)/(maxX-minX),(height-2*pad)/(maxY-minY));
    const project=p=>[(width-(maxX-minX)*scale)/2+(p[0]*factor-minX)*scale,(height+(maxY-minY)*scale)/2-(p[1]-minY)*scale];
    const path = geometry => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map(poly => poly.map(ring => ring.map((point,index) => {const [x,y]=project(point); return `${index?'L':'M'}${x.toFixed(2)},${y.toFixed(2)}`;}).join(' ')+'Z').join(' ')).join(' ');
    const outline=data.towns.map(f=>path(f.geometry)).join(' ');
    host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Carta muta: giurisdizioni del 1790 tratteggiate, comuni attuali riempiti secondo la giurisdizione sovrapposta"><defs><clipPath id="union-modern-clip"><path d="${outline}" fill-rule="evenodd" clip-rule="evenodd"/></clipPath></defs><path d="${outline}" fill="#dedbd3" stroke="none" fill-rule="evenodd"/><g clip-path="url(#union-modern-clip)">${areas.map(({feature,index})=>`<path d="${path(feature.geometry)}" fill="${colors[index]}" fill-opacity=".48" fill-rule="evenodd"/>`).join('')}</g>${areas.map(({group,feature,index})=>`<path d="${path(feature.geometry)}" fill="none" stroke="${colors[index]}" stroke-width="2" stroke-dasharray="6 4"><title>${esc(group.name)}</title></path>`).join('')}<path d="${outline}" fill="none" stroke="#33414a" stroke-width="1"/></svg><div class="population-map-legend">${areas.map(({group,index})=>`<span><i style="background:${colors[index]}"></i>${esc(group.name)}</span>`).join('')}</div><p class="micro-note">Tratteggio: giurisdizioni storiche. Riempimento: porzioni dei comuni attuali comprese in ciascuna giurisdizione. Grigio: nessuna sovrapposizione disponibile. Monfestino non ha una geometria utilizzabile nel dataset.</p>`;
  }

  Promise.all([request('data/storico.geojson'),request('data/terre_castelli_confini_osm.geojson'),request('data/population_1788.json')])
    .then(([historical,modern,population]) => {
      const data = {features:historical.features,towns:modern.features.filter(f => f.properties.name !== 'Provincia di Modena'),groups:population.groups};
      const summaries = [...document.querySelectorAll('.period-summary')];
      summaries.forEach((host,index) => {
        const kind = ['1788','1805','1847','1859'][index];
        // Build entries after accordion setup: 1788 uses its source JSON instead.
        if (kind === '1788') renderAccordion(host,data.groups);
        installMap(host,host.querySelector('h3'),[host.querySelector('.period-bars')].filter(Boolean),kind,data);
      });
      const historicalChart=document.querySelector('#pop-chart')?.closest('.data-chart');
      if(historicalChart) installMap(historicalChart,historicalChart.querySelector('h3'),[historicalChart.querySelector('#pop-chart'),historicalChart.querySelector('.chart-key')].filter(Boolean),'1951',data);
      const modernChart=document.querySelector('#union-chart')?.closest('.union-pop');
      if(modernChart) installMap(modernChart,modernChart.querySelector('h3'),[modernChart.querySelector('#union-chart')],'2026',data);
      overview(document.getElementById('feudal-overview-map'),data);
    }).catch(error => {
      console.error('Riepiloghi territoriali:',error);
      const host = document.getElementById('feudal-overview-map');
      if (host) host.textContent = 'Carta non disponibile. Verifica che siano pubblicati storico.geojson, terre_castelli_confini_osm.geojson e population_1788.json.';
    });
})();
