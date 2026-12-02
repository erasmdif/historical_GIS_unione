// ============================================================================
// historical.js — geometrie storiche, linea del tempo, schede e infografica
// ============================================================================
(() => {
  'use strict';

  const HISTORICAL_DATA_URL = 'data/storico.geojson';
  const ASSET_BASE = 'images/webgis/historical/';
  const INITIAL_YEAR = 2008;
  const historicalLink = new URLSearchParams(window.location.search);
  const YEARS = [1790, 1805, 1827, 1847, 2001, 2008];
  const PARTITION_YEARS = new Set([1805, 1827, 1847]);
  const PRESENTATION_URL = 'documents/info/presentazione_archivissima_2022.pdf';

  const YEAR_META = {
    1790: {
      root: '1',
      domain: 'Dominio Estense',
      short: 'Governo Estense',
      label: 'Giurisdizioni estensi',
      subtitle: 'Gerarchia politico-amministrativa, 1790',
      note: 'Sono visibili esclusivamente le geometrie riferite al 1790.'
    },
    1805: {
      root: 'napoleonico_1805:governo',
      domain: 'Dipartimenti, distretti, cantoni e comuni',
      short: 'Governo napoleonico',
      label: 'Assetto napoleonico · 1805',
      subtitle: 'Regno d’Italia · decreto 8 giugno 1805',
      note: 'La mappa si apre sui cantoni del Panaro e del Reno. Cantoni e distretti ricostruiscono soltanto la porzione coperta dai comuni documentati.'
    },
    1827: {
      root: 'austro_estense_1818_1830:governo',
      domain: 'Provincia, comunità e sezioni',
      short: 'Austro-estense · A',
      label: 'Assetto austro-estense · A',
      subtitle: '1818–1830 · riferimento 1827 · Monfestino ricostituito',
      note: 'Ricostruzione indicativa dell’assetto 1818–1830, con riferimento al 1827: Festà, Ospitaletto e Calizzano e Riccò fanno capo a Monfestino.'
    },
    1847: {
      root: 'austro_estense_1847:governo',
      domain: 'Provincia, comunità e sezioni',
      short: 'Austro-estense · B',
      label: 'Assetto austro-estense · B',
      subtitle: '1847 · comunità e sezioni nei dati di Carlo Roncaglia',
      note: 'Ricostruzione indicativa basata sull’assetto del 1847: Festà, Ospitaletto e Calizzano e Riccò fanno capo a Vignola.'
    },
    2001: {
      root: '24', domain: 'Comuni dell’Unione', modern: true,
      short: 'Nascita dell’Unione',
      label: 'Terre di Castelli · 2001',
      subtitle: 'Assetto amministrativo iniziale, 2001',
      note: 'Sono visibili esclusivamente i confini associati al 2001.'
    },
    2008: {
      root: '24', domain: 'Comuni dell’Unione', modern: true,
      short: 'Assetto ampliato',
      label: 'Terre di Castelli · 2008',
      subtitle: 'Assetto amministrativo, 2008 · con i confini del 2001',
      note: 'Il 2008 mantiene in mappa anche i comuni già associati al 2001.'
    }
  };

  // Il draft colloca Monfestino e Savignano sotto il Marchesato di Vignola.
  // La regola è esclusivamente di presentazione: il GeoJSON sorgente resta invariato.
  const VISUAL_PARENT_OVERRIDES = new Map([
    ['6', '13'],
    ['8', '13']
  ]);

  const HIERARCHY_ORDER = new Map([
    ['1', ['2', '3', '4', '14', '15', '16', '17', '21', '22', '23']],
    ['4', ['5', '7', '33', '13']],
    ['33', ['9', '10', '11', '12']],
    ['13', ['6', '8']],
    ['17', ['18', '19', '20']],
    ['24', ['25', '26', '27', '28', '29', '30', '31', '32']]
  ]);

  const ICON_BY_TYPE = {
    governo: 'icona_corona.png',
    ducato: 'icona_palazzo.png',
    principato: 'icona_giglio.png',
    contea: 'icona_torre.png',
    provincia: 'icona_montagna.png',
    terra: 'icona_torre.png',
    marchesato: 'icona_castello_porta.png',
    giurisdizione: 'icona_torre.png',
    dipartimento: 'icona_palazzo.png',
    distretto: 'icona_torre.png',
    cantone: 'icona_torre.png',
    comune: 'icona_castello_porta.png',
    comunità: 'icona_castello_porta.png',
    sezione: 'icona_torre.png',
    'comune moderno': 'icona_castello_porta.png',
    altro: 'icona_palazzo.png'
  };

  const AUSTRO_YEARS = new Set([1827, 1847]);
  const NAP_DEPARTMENTS = {
    'napoleonico_1805:11': { department: '#91452c', district: '#70351e' },
    'napoleonico_1805:12': { department: '#236e6c', district: '#15595a' }
  };
  const NAP_CANTONS = {
    'Cantone I Modena': ['#dba044', '#9a5d20'],
    'Cantone III Sassuolo': ['#ca704c', '#9e4129'],
    'Cantone II Bazzano': ['#6b9bd3', '#395e97'],
    'Cantone VII Montetortore': ['#62ad96', '#357b69']
  };

  const state = {
    data: null,
    featuresById: new Map(),
    visibleFeatures: [],
    layersById: new Map(),
    layerGroup: null,
    currentYear: INITIAL_YEAR,
    explicitSelection: false,
    historicalPane: null,
    viewMode: 'map',
    selectedFeatureId: null,
    miniMap: null,
    miniLayerGroup: null
  };

  const timelineHost = document.getElementById('historical-year-switcher');
  const timelineNote = document.getElementById('historical-timeline-note');
  const infographic = document.getElementById('historical-infographic');
  const mapStatus = document.getElementById('historical-map-status');
  const mapElement = document.getElementById('map');
  const mapShell = document.querySelector('[data-historical-panel="map"]');
  const viewButtons = Array.from(document.querySelectorAll('[data-historical-view]'));
  const modal = document.getElementById('historical-modal');
  const modalTitle = document.getElementById('historical-modal-title');
  const modalKicker = document.getElementById('historical-modal-kicker');
  const modalBody = document.getElementById('historical-modal-body');

  if (!timelineHost || !mapElement || typeof map === 'undefined' || typeof L === 'undefined') {
    console.warn('Modulo storico non inizializzato: mappa o contenitori non disponibili.');
    return;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function normalizeType(value) {
    return String(value || 'altro').trim().toLowerCase();
  }

  function featureId(feature) {
    return String(feature?.properties?.id ?? feature?.id ?? '');
  }

  function featureYear(feature) {
    return Number(feature?.properties?.anno);
  }

  function displayParentId(feature) {
    const id = featureId(feature);
    const raw = feature?.properties?.parent_id;
    return VISUAL_PARENT_OVERRIDES.get(id) ?? (raw == null || raw === '' ? null : String(raw));
  }

  function iconForFeature(feature) {
    const type = normalizeType(feature?.properties?.tipologia);
    return ASSET_BASE + (ICON_BY_TYPE[type] || 'icona_torre.png');
  }

  function visibleForYear(year) {
    const all = state.data?.features || [];
    return all.filter(feature => {
      const y = featureYear(feature);
      return year === 2008 ? (y === 2001 || y === 2008) : y === year;
    });
  }

  function ringArea(ring) {
    if (!Array.isArray(ring) || ring.length < 3) return 0;
    let area = 0;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      area += Number(a?.[0] || 0) * Number(b?.[1] || 0) - Number(b?.[0] || 0) * Number(a?.[1] || 0);
    }
    return Math.abs(area / 2);
  }

  function geometryArea(geometry) {
    if (!geometry) return 0;
    if (geometry.type === 'Polygon') {
      return ringArea(geometry.coordinates?.[0]);
    }
    if (geometry.type === 'MultiPolygon') {
      return (geometry.coordinates || []).reduce((sum, polygon) => sum + ringArea(polygon?.[0]), 0);
    }
    return 0;
  }

  function geometryHasCoordinates(geometry) {
    if (!geometry || !Array.isArray(geometry.coordinates)) return false;
    const stack = [geometry.coordinates];
    while (stack.length) {
      const item = stack.pop();
      if (!Array.isArray(item)) continue;
      if (item.length >= 2 && Number.isFinite(Number(item[0])) && Number.isFinite(Number(item[1]))) return true;
      item.forEach(child => stack.push(child));
    }
    return false;
  }

  function hueFromId(id) {
    let hash = 0;
    for (const char of String(id)) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
    return Math.abs(hash) % 360;
  }

  function hasVisibleChildren(feature) {
    const id = featureId(feature);
    return state.visibleFeatures.some(candidate => displayParentId(candidate) === id);
  }

  function isNapoleonicBackdrop(feature) {
    return featureYear(feature) === 1805 && feature.properties.livello === 'dipartimento'
      && !NAP_DEPARTMENTS[featureId(feature)];
  }

  function napoleonicStyle(feature) {
    const { livello, nome, cantone, parent_id } = feature.properties;
    const style = { pane: 'historicalPane', opacity: 0.94 };
    if (livello === 'dipartimento') {
      const palette = NAP_DEPARTMENTS[featureId(feature)];
      return palette
        ? { ...style, color: palette.department, weight: 2.4, dashArray: '12 6', fill: false }
        : { ...style, color: '#7e8284', weight: 1.15, opacity: 0.45, dashArray: '4 6', fill: false };
    }
    if (livello === 'distretto') {
      return { ...style, color: NAP_DEPARTMENTS[parent_id]?.district || '#68524a',
        weight: 2.6, dashArray: '5 4', fill: false };
    }
    const [fillColor, color] = NAP_CANTONS[livello === 'cantone' ? nome : cantone] || ['#cf9668', '#9a5a32'];
    return { ...style, color, weight: 1.65, fill: true, fillColor, fillOpacity: 0.54 };
  }

  function partitionStyle(feature) {
    const { livello, parent_id } = feature.properties;
    if (featureYear(feature) === 1805) return napoleonicStyle(feature);
    const overview = livello === 'dipartimento' || livello === 'comunita';
    const palette = [23, 332, 296, 148, 44, 254];
    const community = overview ? feature : state.featuresById.get(String(parent_id));
    const key = community?.properties?.nome;
    const hue = palette[hueFromId(key || featureId(feature)) % palette.length];
    return {
      pane: 'historicalPane',
      color: `hsl(${hue} 48% ${overview ? 32 : 40}%)`,
      weight: overview ? 2.4 : 1.65,
      opacity: 0.94,
      dashArray: overview ? '7 4' : undefined,
      fillColor: `hsl(${hue} 57% ${overview ? 72 : 55}%)`,
      fillOpacity: overview ? 0.08 : 0.32
    };
  }

  function historicalStyle(feature) {
    if (PARTITION_YEARS.has(featureYear(feature))) return partitionStyle(feature);
    const id = featureId(feature);
    const parentId = displayParentId(feature);
    const hasChildren = hasVisibleChildren(feature);

    if (featureYear(feature) === 2001 || featureYear(feature) === 2008) {
      if (id === '24') {
        return {
          pane: 'historicalPane',
          color: '#7c8f79',
          weight: 2.4,
          opacity: 0.90,
          dashArray: '9 6',
          fillColor: '#d7e2d7',
          fillOpacity: 0.09
        };
      }
      if (featureYear(feature) === 2008) {
        return {
          pane: 'historicalPane',
          color: '#456f67',
          weight: 2.5,
          opacity: 0.95,
          fillColor: '#b9d2c8',
          fillOpacity: 0.34
        };
      }
      return {
        pane: 'historicalPane',
        color: '#7c8f79',
        weight: 2.15,
        opacity: 0.92,
        fillColor: '#d7e2d7',
        fillOpacity: 0.30
      };
    }

    if (id === '1') {
      return {
        pane: 'historicalPane',
        color: '#71523b',
        weight: 2.8,
        opacity: 0.92,
        dashArray: '10 5',
        fillColor: '#eadfce',
        fillOpacity: 0.09
      };
    }
    if (id === '4') {
      return {
        pane: 'historicalPane',
        color: '#936347',
        weight: 2.4,
        opacity: 0.92,
        fillColor: '#e4cfb7',
        fillOpacity: 0.14
      };
    }
    if (id === '33') {
      return {
        pane: 'historicalPane',
        color: '#934123',
        weight: 2.35,
        opacity: 0.96,
        dashArray: '7 4',
        fillColor: '#e7c7b4',
        fillOpacity: 0.16
      };
    }
    if (id === '13') {
      return {
        pane: 'historicalPane',
        color: '#735d78',
        weight: 2.35,
        opacity: 0.96,
        dashArray: '7 4',
        fillColor: '#d9c9df',
        fillOpacity: 0.17
      };
    }

    // Tutti i figli dei Feudi Rangoni condividono tonalità terracotta.
    if (parentId === '33') {
      const lightness = 76 + (Number(id) % 4) * 3;
      return {
        pane: 'historicalPane',
        color: '#9b4c30',
        weight: 2.15,
        opacity: 0.96,
        fillColor: `hsl(18 44% ${lightness}%)`,
        fillOpacity: 0.40
      };
    }

    // Tutti i figli del Marchesato di Vignola condividono tonalità malva.
    if (parentId === '13') {
      const lightness = 78 + (Number(id) % 3) * 3;
      return {
        pane: 'historicalPane',
        color: '#715a78',
        weight: 2.15,
        opacity: 0.96,
        fillColor: `hsl(279 26% ${lightness}%)`,
        fillOpacity: 0.39
      };
    }

    const hue = hueFromId(id);
    return {
      pane: 'historicalPane',
      color: `hsl(${hue} 25% 47%)`,
      weight: hasChildren ? 2.15 : 1.85,
      opacity: 0.90,
      fillColor: `hsl(${hue} 34% 82%)`,
      fillOpacity: hasChildren ? 0.16 : 0.34
    };
  }

  function hoverStyle(feature) {
    const base = historicalStyle(feature);
    if (isNapoleonicBackdrop(feature)) return base;
    if (featureYear(feature) === 1805) return {
      ...base, weight: base.weight + .85, opacity: 1,
      fillOpacity: base.fill === false ? 0 : 0.67
    };
    return {
      ...base,
      weight: Math.max(3, Number(base.weight || 2) + 1),
      opacity: 1,
      fillOpacity: Math.min(0.54, Number(base.fillOpacity || 0.2) + 0.15)
    };
  }

  function ensurePane() {
    if (!map.getPane('historicalPane')) map.createPane('historicalPane');
    state.historicalPane = map.getPane('historicalPane');
    state.historicalPane.style.zIndex = '315';
    state.historicalPane.style.pointerEvents = 'auto';
  }

  function clearHistoricalLayers() {
    if (state.layerGroup && map.hasLayer(state.layerGroup)) map.removeLayer(state.layerGroup);
    state.layersById.clear();
    state.layerGroup = L.layerGroup();
  }

  function bindFeatureLayer(feature, layer) {
    const base = historicalStyle(feature);
    layer.setStyle(base);

    const partition = PARTITION_YEARS.has(featureYear(feature));
    if (partition) layer.bindTooltip(escapeHtml(feature.properties.nome), { sticky: true });
    layer.on('mouseover', event => {
      event.target.setStyle(hoverStyle(feature));
      // Nei nuovi assetti i livelli di dettaglio devono restare sopra i contenitori.
      if (!partition) event.target.bringToFront();
    });
    layer.on('mouseout', event => {
      event.target.setStyle(historicalStyle(feature));
    });
    layer.on('click', event => {
      if (event?.originalEvent) L.DomEvent.stopPropagation(event.originalEvent);
      openFeatureModal(feature);
    });
  }

  function fitVisibleLayers({ animate = true } = {}) {
    const local = state.currentYear === 1805
      ? state.visibleFeatures.filter(f => f.properties.livello === 'cantone' || f.properties.livello === 'comune')
        .map(f => state.layersById.get(featureId(f))).filter(Boolean) : [];
    const layers = local.length ? local : Array.from(state.layersById.values());
    if (!layers.length) return;
    const bounds = L.featureGroup(layers).getBounds();
    if (!bounds.isValid()) return;
    map.fitBounds(bounds, {
      paddingTopLeft: [35, 55],
      paddingBottomRight: [35, 35],
      maxZoom: state.currentYear === 1790 ? 8 : 10,
      animate,
      duration: 0.65
    });
  }

  function napoleonicMapStack(features) {
    const derived = new Set(features.filter(f => f.properties.livello === 'cantone'
      && geometryHasCoordinates(f.geometry)).map(featureId));
    const order = f => isNapoleonicBackdrop(f) ? 0 : f.properties.livello === 'dipartimento' ? 1
      : f.properties.livello === 'distretto' ? 3 : 2;
    return features
      .filter(f => f.properties.livello !== 'comune' || !derived.has(displayParentId(f)))
      .sort((a, b) => order(a) - order(b));
  }

  function renderMapLayers({ fit = true } = {}) {
    clearHistoricalLayers();
    state.visibleFeatures = visibleForYear(state.currentYear);

    const detailRank = f => ['comune', 'sezione'].includes(f.properties?.livello) ? 1 : 0;
    const ordered = state.currentYear === 1805 ? napoleonicMapStack(state.visibleFeatures)
      : [...state.visibleFeatures].sort((a, b) => detailRank(a) - detailRank(b) || geometryArea(b.geometry) - geometryArea(a.geometry));

    ordered.forEach(feature => {
      if (!geometryHasCoordinates(feature?.geometry)) return;
      const id = featureId(feature);
      const geoLayer = L.geoJSON(feature, {
        pane: 'historicalPane',
        style: historicalStyle,
        interactive: true
      });
      geoLayer.eachLayer(layer => bindFeatureLayer(feature, layer));
      geoLayer.addTo(state.layerGroup);
      state.layersById.set(id, geoLayer);
    });

    state.layerGroup.addTo(map);
    mapElement.classList.add('historical-mode');
    updateZoomMarkerVisibility();
    if (fit) window.setTimeout(() => fitVisibleLayers(), 50);
  }

  function updateMapStatus() {
    if (!mapStatus) return;
    const y = state.currentYear;
    const count = state.layersById.size;
    const legend = y === 1805
      ? [['canton', 'Cantoni'], ['district', 'Distretti'], ['department', 'Panaro e Reno'], ['backdrop', 'Altri dip.']].map(([key, name]) =>
        `<span class="historical-map-status__key"><i class="historical-map-status__swatch is-nap-${key}" aria-hidden="true"></i>${name}</span>`).join('')
      : y === 2008
      ? '<span class="historical-map-status__swatch is-2001"></span>2001 <span class="historical-map-status__swatch is-2008"></span>2008'
      : `<span class="historical-map-status__swatch is-${y}"></span>${y}`;
    mapStatus.innerHTML = `
      <strong>${escapeHtml(YEAR_META[y].label)}</strong>
      ${y === 1805 ? '' : `<span>${count} geometrie${PARTITION_YEARS.has(y) ? ' ricostruite' : ''}</span>`}
      <span class="historical-map-status__legend">${legend}</span>
    `;
  }

  function updateTimeline() {
    timelineHost.querySelectorAll('[data-historical-year]').forEach(button => {
      const active = Number(button.dataset.historicalYear) === state.currentYear;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
    });
    if (timelineNote) timelineNote.textContent = YEAR_META[state.currentYear].note;
  }

  function selectYear(year, { explicit = false, fit = true } = {}) {
    if (!YEARS.includes(Number(year))) return;
    if (state.currentYear !== Number(year)) closeFeatureModal();
    state.currentYear = Number(year);
    if (explicit) state.explicitSelection = true;
    updateTimeline();
    renderMapLayers({ fit: fit && state.viewMode === 'map' });
    updateMapStatus();
    if (state.viewMode === 'infographic') renderInfographic();
  }

  function buildTimeline() {
    timelineHost.innerHTML = YEARS.map(year => `
      <button
        type="button"
        class="historical-year"
        role="tab"
        aria-selected="${year === INITIAL_YEAR ? 'true' : 'false'}"
        data-historical-year="${year}"
      >
        <span class="historical-year__dot"></span>
        <span class="historical-year__copy">
          <strong>${year}</strong>
          <small>${escapeHtml(YEAR_META[year].short)}</small>
        </span>
      </button>
    `).join('');

    timelineHost.addEventListener('click', event => {
      const button = event.target.closest('[data-historical-year]');
      if (!button) return;
      selectYear(Number(button.dataset.historicalYear), { explicit: true, fit: true });
    });

    timelineHost.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const index = YEARS.indexOf(state.currentYear);
      const nextIndex = event.key === 'ArrowRight'
        ? Math.min(YEARS.length - 1, index + 1)
        : Math.max(0, index - 1);
      const next = timelineHost.querySelector(`[data-historical-year="${YEARS[nextIndex]}"]`);
      next?.focus();
      selectYear(YEARS[nextIndex], { explicit: true, fit: true });
    });
  }

  function getAncestors(feature) {
    const result = [];
    const visited = new Set();
    let parentId = displayParentId(feature);
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = state.featuresById.get(parentId);
      if (!parent) break;
      result.push(parent);
      parentId = displayParentId(parent);
    }
    return result;
  }

  function historyParagraph(feature) {
    const text = String(feature?.properties?.storia || '').trim();
    return text ? `<p class="historical-story__text">${escapeHtml(text)}</p>` : '';
  }

  function sourceBlock(feature) {
    const props = feature.properties || {};
    const source = String(props.source || '').trim();
    const localPage = Number.isInteger(props.pagina_fonte) && props.pagina_fonte > 0;
    const references = Array.isArray(props.fonti_storiche)
      ? props.fonti_storiche.filter(item => item?.label && /^https?:\/\//i.test(item.url || '')) : [];
    const technical = PARTITION_YEARS.has(featureYear(feature)) ? [
      props.copertura_geometria ? ['Copertura', props.copertura_geometria] : null,
      props.metodo ? ['Metodo', props.metodo] : null,
      props.affidabilita ? ['Affidabilità', props.affidabilita === 'parziale' ? 'Copertura parziale' : props.affidabilita] : null,
      props.note ? ['Note sui confini', props.note] : null
    ].filter(Boolean) : [];
    if (!source && !localPage && !references.length && !technical.length) return '';
    return `
      <div class="historical-story__source">
        <strong>Fonti</strong>
        ${source ? `<p>${escapeHtml(source)}</p>` : ''}
        ${localPage ? `<a href="${PRESENTATION_URL}#page=${props.pagina_fonte}" target="_blank" rel="noopener">Presentazione Archivissima · diapositiva ${props.pagina_fonte}</a>` : ''}
        ${references.length ? `<ul class="historical-story__references">${references.map(item =>
          `<li><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.label)}</a></li>`
        ).join('')}</ul>` : ''}
        ${technical.length ? `<details class="historical-story__cartography">
          <summary>Note cartografiche</summary>
          <dl>${technical.map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
        </details>` : ''}
      </div>
    `;
  }

  function historicalFacts(props) {
    const year = Number(props.anno);
    if (!PARTITION_YEARS.has(year)) return '';
    const format = n => new Intl.NumberFormat('it-IT', { minimumGroupingDigits: 1 }).format(n);
    const text = [
      year === 1827 && Number.isFinite(props.popolazione_1847) ? `Per confronto, popolazione della sezione nel 1847: ${format(props.popolazione_1847)} ab.` : '',
      Number.isFinite(props.popolazione_1847_sezioni) ? `Somma delle sezioni rappresentate, su dati del 1847: ${format(props.popolazione_1847_sezioni)} ab.` : '',
      props.comuni_attuali ? `Comuni attuali di riferimento: ${props.comuni_attuali}.` : ''
    ].filter(Boolean);
    return text.length ? `<ul class="historical-story__facts">${text.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : '';
  }

  function featureDetailsHtml(feature) {
    const props = feature.properties || {};
    const ancestors = getAncestors(feature);
    const lineage = [...ancestors].reverse().concat(feature);
    const cantonMunicipalities = featureYear(feature) === 1805 && props.livello === 'cantone'
      ? childrenOf(featureId(feature), state.visibleFeatures) : [];
    return `
      <nav class="historical-lineage" aria-label="Gerarchia territoriale">
        ${lineage.map((item, index) => `
          ${index ? '<i class="bi bi-chevron-right"></i>' : ''}
          <button type="button" data-focus-historical="${escapeHtml(featureId(item))}">${escapeHtml(item.properties?.nome || '')}</button>
        `).join('')}
      </nav>

      <section class="historical-story historical-story--main">
        <header>
          <img src="${iconForFeature(feature)}" alt="" />
          <div>
            <span>Storia del luogo</span>
            <h3>${escapeHtml(props.nome || '')}</h3>
          </div>
        </header>
        ${historyParagraph(feature)}
        ${historicalFacts(props)}
        ${sourceBlock(feature)}
      </section>

      ${cantonMunicipalities.length ? `
        <section class="historical-ancestors">
          <div class="historical-ancestors__heading"><h3>Comuni documentati del cantone</h3></div>
          ${renderNestedList(cantonMunicipalities, state.visibleFeatures)}
        </section>` : ''}

      <section class="historical-ancestors">
        <div class="historical-ancestors__heading">
          <span>Contesto gerarchico</span>
          <h3>Storie delle giurisdizioni superiori</h3>
        </div>
        ${ancestors.length ? ancestors.map((ancestor, index) => `
          <article class="historical-story historical-story--ancestor">
            <header>
              <img src="${iconForFeature(ancestor)}" alt="" />
              <div>
                <span>${index === 0 ? 'Livello superiore diretto' : `Livello superiore ${index + 1}`}</span>
                <h4>${escapeHtml(ancestor.properties?.nome || '')}</h4>
              </div>
              <button type="button" data-focus-historical="${escapeHtml(featureId(ancestor))}" title="Mostra il territorio documentato">
                <i class="bi bi-geo-alt"></i>
              </button>
            </header>
            ${historyParagraph(ancestor)}
            ${sourceBlock(ancestor)}
          </article>
        `).join('') : '<p class="historical-empty">Questa entità non ha giurisdizioni superiori nel dataset.</p>'}
      </section>
    `;
  }

  function openFeatureModal(feature) {
    if (!modal || !modalTitle || !modalBody) return;
    const props = feature.properties || {};
    modalKicker.textContent = `${props.tipologia || 'Giurisdizione'} · ${props.anno || ''}`;
    modalTitle.textContent = props.nome || 'Senza nome';
    modalBody.innerHTML = featureDetailsHtml(feature);

    modal.hidden = false;
    document.body.classList.add('historical-modal-open');
    modal.querySelector('.historical-modal__close')?.focus();
  }

  function closeFeatureModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('historical-modal-open');
  }

  function miniMapFeatures(feature) {
    if (featureYear(feature) === 1805 && feature.properties.livello !== 'comune') {
      return napoleonicMapStack([feature, ...descendantFeatures(feature)])
        .filter(item => geometryHasCoordinates(item.geometry));
    }
    if (geometryHasCoordinates(feature?.geometry)) return [feature];
    return descendantFeatures(feature).filter(item => geometryHasCoordinates(item.geometry));
  }

  function ensureMiniMap() {
    const host = document.getElementById('historical-mini-map');
    if (!host) return null;
    if (state.miniMap && state.miniMap.getContainer() !== host) {
      state.miniMap.remove();
      state.miniMap = null;
      state.miniLayerGroup = null;
    }
    if (state.miniMap) return state.miniMap;
    state.miniMap = L.map(host, {
      zoomControl: true,
      attributionControl: false,
      dragging: true,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      boxZoom: false,
      keyboard: false,
      minZoom: 6
    });
    // Styles from the main map must have a matching pane on this map too.
    state.miniMap.createPane('historicalPane');
    state.miniMap.getPane('historicalPane').style.zIndex = '410';
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(state.miniMap);
    state.miniLayerGroup = L.layerGroup().addTo(state.miniMap);
    state.miniMap.setView([44.5, 10.95], 8);
    return state.miniMap;
  }

  function renderMiniMapSelection(feature) {
    const miniMap = ensureMiniMap();
    if (!miniMap || !state.miniLayerGroup) return;
    state.miniLayerGroup.clearLayers();
    const features = miniMapFeatures(feature);
    if (!features.length) return;
    const selectedId = featureId(feature);
    const layer = L.geoJSON({ type: 'FeatureCollection', features }, {
      interactive: false,
      style: candidate => {
        if (featureYear(candidate) === 1805) return napoleonicStyle(candidate);
        const direct = featureId(candidate) === selectedId;
        return {
          color: direct ? '#762d1b' : '#8e4c32',
          weight: direct ? 3 : 2,
          opacity: 1,
          fillColor: direct ? '#b75b3b' : '#ce9277',
          fillOpacity: direct ? 0.48 : 0.35
        };
      }
    }).addTo(state.miniLayerGroup);
    const bounds = layer.getBounds();
    window.setTimeout(() => {
      if (state.miniMap !== miniMap || !miniMap.getContainer().isConnected) return;
      miniMap.invalidateSize();
      if (bounds.isValid()) miniMap.fitBounds(bounds, { padding: [22, 22], maxZoom: 12, animate: false });
    }, 30);
  }

  function selectInfographicFeature(id) {
    const feature = state.featuresById.get(String(id));
    const inspector = infographic?.querySelector('[data-historical-inspector-body]');
    if (!feature || !inspector) return;
    state.selectedFeatureId = featureId(feature);
    infographic.querySelectorAll('[data-focus-historical]').forEach(button => {
      const active = button.dataset.focusHistorical === state.selectedFeatureId;
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const props = feature.properties || {};
    const inspectorKicker = infographic.querySelector('[data-historical-inspector-kicker]');
    const inspectorTitle = infographic.querySelector('[data-historical-inspector-title]');
    if (inspectorKicker) inspectorKicker.textContent = `${props.tipologia || 'Giurisdizione'} · ${props.anno || ''}`;
    if (inspectorTitle) inspectorTitle.textContent = props.nome || 'Senza nome';
    inspector.innerHTML = featureDetailsHtml(feature);
    renderMiniMapSelection(feature);
  }

  function scrollToInfographicInspector() {
    const inspector = infographic?.querySelector('.historical-infographic__inspector');
    if (!inspector) return;
    inspector.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start'
    });
    inspector.classList.remove('is-arriving');
    window.requestAnimationFrame(() => inspector.classList.add('is-arriving'));
    window.setTimeout(() => inspector.classList.remove('is-arriving'), 900);
  }

  function scrollToHierarchyTree() {
    const tree = infographic?.querySelector('.historical-hierarchy-canvas');
    tree?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start'
    });
  }

  function setViewMode(mode) {
    const next = mode === 'infographic' ? 'infographic' : 'map';
    state.viewMode = next;
    viewButtons.forEach(button => {
      const active = button.dataset.historicalView === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (mapShell) mapShell.hidden = next !== 'map';
    if (infographic) infographic.hidden = next !== 'infographic';
    if (next === 'infographic') {
      closeFeatureModal();
      renderInfographic();
    } else {
      window.setTimeout(() => {
        map.invalidateSize();
        fitVisibleLayers({ animate: false });
      }, 40);
    }
  }

  function descendantFeatures(feature) {
    const output = [];
    const queue = [featureId(feature)];
    const visited = new Set(queue);
    while (queue.length) {
      const parentId = queue.shift();
      state.visibleFeatures.forEach(candidate => {
        const id = featureId(candidate);
        if (displayParentId(candidate) !== parentId || visited.has(id)) return;
        visited.add(id);
        output.push(candidate);
        queue.push(id);
      });
    }
    return output;
  }

  function focusLayersForFeature(feature) {
    const direct = state.layersById.get(featureId(feature));
    if (direct) return [direct];

    const descendants = descendantFeatures(feature)
      .map(item => state.layersById.get(featureId(item)))
      .filter(Boolean);
    if (descendants.length) return descendants;

    const ancestor = getAncestors(feature).find(item => state.layersById.has(featureId(item)));
    if (ancestor) return [state.layersById.get(featureId(ancestor))];

    return Array.from(state.layersById.values());
  }

  function focusFeature(id, { openModalAfter = false } = {}) {
    const key = String(id);
    const feature = state.featuresById.get(key);
    if (!feature) return;
    const period = state.currentYear;
    const layers = focusLayersForFeature(feature);

    closeFeatureModal();
    document.querySelector('.historical-map-shell')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    window.setTimeout(() => {
      if (state.currentYear !== period || state.viewMode !== 'map') return;
      map.invalidateSize();
      if (layers.length) {
        // I comuni del 1805 restano consultabili anche quando la mappa mostra
        // solo il loro cantone. Inquadra il singolo comune senza aggiungere altri riempimenti.
        const municipality = period === 1805 && feature.properties.livello === 'comune';
        const bounds = municipality ? L.geoJSON(feature).getBounds() : L.featureGroup(layers).getBounds();
        if (bounds?.isValid()) {
          map.flyToBounds(bounds, {
            padding: [55, 55],
            maxZoom: Math.max(9, Math.min(12, map.getBoundsZoom(bounds) + 1)),
            duration: 0.8
          });
        }
        layers.forEach(layer => layer.eachLayer(path => {
          if (period === 1805) {
            // Mantieni il tratteggio, i colori e l'ordine semantico dei layer.
            const entry = [...state.layersById.entries()].find(([, value]) => value === layer);
            const layerFeature = state.featuresById.get(entry?.[0]);
            if (layerFeature) path.setStyle(hoverStyle(layerFeature));
          } else {
            path.setStyle({ weight: 5, opacity: 1, fillOpacity: 0.56, color: '#8f341f' });
            path.bringToFront();
          }
        }));
      }
      window.setTimeout(() => {
        if (state.currentYear !== period || state.viewMode !== 'map') return;
        layers.forEach(layer => {
          const layerFeature = state.featuresById.get(
            Array.from(state.layersById.entries()).find(([, value]) => value === layer)?.[0] || key
          ) || feature;
          layer.eachLayer(path => path.setStyle(historicalStyle(layerFeature)));
        });
        if (openModalAfter) openFeatureModal(feature);
      }, 1250);
    }, 420);
  }

  function childrenOf(parentId, featureSet) {
    const id = String(parentId);
    const preferred = HIERARCHY_ORDER.get(id) || [];
    const rank = new Map(preferred.map((childId, index) => [childId, index]));
    return featureSet
      .filter(feature => displayParentId(feature) === id)
      .sort((a, b) => {
        const aid = featureId(a);
        const bid = featureId(b);
        const ar = rank.has(aid) ? rank.get(aid) : Number.MAX_SAFE_INTEGER;
        const br = rank.has(bid) ? rank.get(bid) : Number.MAX_SAFE_INTEGER;
        if (ar !== br) return ar - br;
        return String(a.properties?.nome || '').localeCompare(String(b.properties?.nome || ''), 'it');
      });
  }

  function descendantCount(feature, featureSet) {
    const children = childrenOf(featureId(feature), featureSet);
    return children.length + children.reduce((sum, child) => sum + descendantCount(child, featureSet), 0);
  }

  function renderEntityButton(feature, className = 'hierarchy-card') {
    return `
      <button type="button" class="${className}" data-focus-historical="${escapeHtml(featureId(feature))}">
        <img src="${iconForFeature(feature)}" alt="" />
        <span>${escapeHtml(feature.properties?.nome || '')}</span>
        <small>${escapeHtml(feature.properties?.tipologia || '')}</small>
      </button>
    `;
  }

  function renderNestedList(features, featureSet, depth = 0) {
    if (!features.length) return '';
    return `
      <ul class="hierarchy-nested hierarchy-nested--depth-${depth}">
        ${features.map(feature => {
          const children = childrenOf(featureId(feature), featureSet);
          return `
            <li>
              ${renderEntityButton(feature, 'hierarchy-list-card')}
              ${renderNestedList(children, featureSet, depth + 1)}
            </li>
          `;
        }).join('')}
      </ul>
    `;
  }

  function infographicTitle(year, root) {
    return root?.properties?.nome || YEAR_META[year].label;
  }

  function renderAustroHierarchy(provinces, features) {
    const current = state.featuresById.get(String(state.selectedFeatureId || ''));
    const activePath = new Set(current ? [current, ...getAncestors(current)].map(featureId) : []);
    return provinces.map(province => {
      const communities = childrenOf(featureId(province), features);
      return `
        <section class="hierarchy-province" aria-label="${escapeHtml(province.properties.nome)}">
          <div class="hierarchy-root-wrap">
            ${renderEntityButton(province, 'hierarchy-root')}
            <div class="hierarchy-domain">Comunità della provincia</div>
          </div>
          <div class="hierarchy-communities">
            ${communities.map(community => {
              const sections = childrenOf(featureId(community), features);
              return `
                <details class="hierarchy-community"${activePath.has(featureId(community)) ? ' open' : ''}>
                  <summary>
                    <img src="${iconForFeature(community)}" alt="" />
                    <span><strong>${escapeHtml(community.properties.nome)}</strong>
                      <small>${sections.length} ${sections.length === 1 ? 'sezione' : 'sezioni'}</small></span>
                    <i class="bi bi-chevron-down" aria-hidden="true"></i>
                  </summary>
                  <div class="hierarchy-community__body">
                    <button type="button" class="hierarchy-community__inspect" data-focus-historical="${escapeHtml(featureId(community))}">
                      <i class="bi bi-geo-alt" aria-hidden="true"></i> Territorio e scheda della comunità
                    </button>
                    <ul class="hierarchy-nested">
                      ${sections.map(section => `
                        <li>
                          ${renderEntityButton(section, 'hierarchy-list-card')}
                          ${section.properties.comuni_attuali ? `<small class="hierarchy-community__today">Comuni attuali: ${escapeHtml(section.properties.comuni_attuali)}</small>` : ''}
                        </li>`).join('')}
                    </ul>
                  </div>
                </details>`;
            }).join('')}
          </div>
        </section>`;
    }).join('');
  }

  function renderInfographic() {
    if (!infographic) return;
    if (state.miniMap) {
      state.miniMap.remove();
      state.miniMap = null;
      state.miniLayerGroup = null;
    }
    const featureSet = [...state.visibleFeatures];
    const visibleIds = new Set(featureSet.map(featureId));
    const roots = featureSet.filter(feature => {
      const parentId = displayParentId(feature);
      return !parentId || !visibleIds.has(parentId);
    });
    const year = state.currentYear;
    const meta = YEAR_META[year];
    const root = roots.find(feature => featureId(feature) === meta.root) || roots[0];
    if (!root) {
      infographic.hidden = true;
      return;
    }

    const firstLevel = childrenOf(featureId(root), featureSet).filter(feature => {
      const name = String(feature.properties?.nome || '').trim().toLowerCase();
      const type = normalizeType(feature.properties?.tipologia);
      return name !== 'altro' && type !== 'altro';
    });
    const parentBranches = firstLevel.filter(feature => childrenOf(featureId(feature), featureSet).length > 0);
    const provinces = AUSTRO_YEARS.has(year) ? firstLevel.filter(f => f.properties.livello === 'provincia') : [];
    const modern = meta.modern;
    const crest = modern ? 'icona_castello_porta.png'
      : year === 1805 ? 'icona_corona.png' : 'stemma_estense.png';

    infographic.innerHTML = `
      <div class="historical-infographic__paper ${modern ? 'is-modern' : 'is-estense'}">
        <img class="historical-decoration historical-decoration--crest" src="${ASSET_BASE}${crest}" alt="" />
        <img class="historical-decoration historical-decoration--putto" src="${ASSET_BASE}putto_cartografo.png" alt="" />
        <img class="historical-decoration historical-decoration--city" src="${ASSET_BASE}paesaggio_citta.png" alt="" />
        <img class="historical-decoration historical-decoration--mountains" src="${ASSET_BASE}paesaggio_monti.png" alt="" />

        <header class="historical-infographic__header">
          <span>Atlante delle giurisdizioni</span>
          <h2>${escapeHtml(infographicTitle(year, root))}</h2>
          <p>${escapeHtml(YEAR_META[year].subtitle)}</p>
        </header>

        <div class="historical-infographic__layout">
          <div class="historical-hierarchy-canvas">
            ${provinces.length ? renderAustroHierarchy(provinces, featureSet) : `
            <div class="hierarchy-root-wrap">
              ${renderEntityButton(root, 'hierarchy-root')}
              <div class="hierarchy-domain">${escapeHtml(meta.domain)}</div>
            </div>

            <div class="hierarchy-first-level" style="--entity-count:${Math.max(1, firstLevel.length)}">
              ${firstLevel.map(feature => {
                const hasDescendants = childrenOf(featureId(feature), featureSet).length > 0;
                return renderEntityButton(feature, `hierarchy-card${hasDescendants ? ' has-descendants' : ''}`);
              }).join('')}
            </div>

            ${parentBranches.length ? `
              <div class="hierarchy-subtrees">
                ${parentBranches.map(parent => {
                  const children = childrenOf(featureId(parent), featureSet);
                  const total = descendantCount(parent, featureSet);
                  return `
                    <section class="hierarchy-subtree ${total > 5 ? 'is-wide' : ''}">
                      <header>
                        ${renderEntityButton(parent, 'hierarchy-subtree__parent')}
                        <span>${total} ${total === 1 ? 'giurisdizione dipendente' : 'giurisdizioni dipendenti'}</span>
                      </header>
                      ${renderNestedList(children, featureSet)}
                    </section>
                  `;
                }).join('')}
              </div>
            ` : ''}`}

            <footer class="historical-infographic__footer">
              <span></span>
              <p>${provinces.length ? 'Apri una comunità per consultarne le sezioni e i comuni attuali di riferimento.' : 'Seleziona un’entità per visualizzare territorio e scheda.'}</p>
              <span></span>
            </footer>
          </div>

          <aside class="historical-infographic__inspector" aria-live="polite">
            <header class="historical-infographic__inspector-head">
              <div>
                <span data-historical-inspector-kicker></span>
                <h3 data-historical-inspector-title></h3>
              </div>
              <button type="button" class="historical-inspector-back" data-historical-back-to-tree title="Torna al diagramma gerarchico" aria-label="Torna al diagramma gerarchico">
                <i class="bi bi-diagram-3"></i>
              </button>
            </header>
            <div class="historical-mini-map-wrap">
              <div id="historical-mini-map" class="historical-mini-map" aria-label="Territorio selezionato"></div>
              <span class="historical-mini-map__credit">© OpenStreetMap contributors</span>
            </div>
            <div class="historical-infographic__inspector-body" data-historical-inspector-body></div>
          </aside>
        </div>
      </div>
    `;
    infographic.hidden = state.viewMode !== 'infographic';

    const current = state.featuresById.get(String(state.selectedFeatureId || ''));
    const selected = current && featureSet.some(feature => featureId(feature) === featureId(current)) ? current : (provinces[0] || root);
    state.selectedFeatureId = featureId(selected);
    window.setTimeout(() => selectInfographicFeature(state.selectedFeatureId), 0);
  }

  function updateZoomMarkerVisibility() {
    const zoom = map.getZoom();
    mapElement.classList.toggle('historical-close-zoom', zoom >= 12);
    mapElement.classList.toggle('historical-mid-zoom', zoom >= 10 && zoom < 12);
  }

  function bindGlobalInteractions() {
    map.on('zoomend', updateZoomMarkerVisibility);

    document.addEventListener('click', event => {
      const focusButton = event.target.closest('[data-focus-historical]');
      if (focusButton) {
        event.preventDefault();
        const id = focusButton.dataset.focusHistorical;
        if (focusButton.closest('#historical-infographic')) {
          selectInfographicFeature(id);
          if (focusButton.closest('.historical-hierarchy-canvas')) scrollToInfographicInspector();
          return;
        }
        focusFeature(id, {
          openModalAfter: focusButton.closest('.historical-modal') != null
        });
        return;
      }
      if (event.target.closest('[data-historical-back-to-tree]')) {
        event.preventDefault();
        scrollToHierarchyTree();
        return;
      }
      if (event.target.closest('[data-historical-close]')) closeFeatureModal();
    });

    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && modal && !modal.hidden) closeFeatureModal();
    });

    viewButtons.forEach(button => {
      button.addEventListener('click', () => setViewMode(button.dataset.historicalView));
    });
  }

  async function initHistoricalMap() {
    buildTimeline();
    bindGlobalInteractions();
    ensurePane();

    try {
      const response = await fetch(HISTORICAL_DATA_URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
        throw new Error('Il file non è un FeatureCollection valido.');
      }
      state.data = data;
      data.features.forEach(feature => state.featuresById.set(featureId(feature), feature));
      const requestedYear = Number(historicalLink.get('historicalYear'));
      selectYear(YEARS.includes(requestedYear) ? requestedYear : INITIAL_YEAR, { explicit: false, fit: true });
      setViewMode(historicalLink.get('historicalView') === 'infographic' ? 'infographic' : 'map');
    } catch (error) {
      console.error('Errore caricamento storico.geojson', error);
      if (mapStatus) {
        mapStatus.innerHTML = '<strong>Dati storici non disponibili</strong><span>Controlla data/storico.geojson</span>';
      }
    }
  }

  initHistoricalMap();
})();
