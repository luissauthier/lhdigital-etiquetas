// js/svgGenerator.js
// Gerador A3 em SVG (ARTE + FACA) baseado nas facas SVG.
// Requisitos:
// - /assets/facas/faca_p.svg, faca_g.svg, faca_mix.svg
// - assets/fonts/calibri-bold.ttf para texto em curva (path)
// - js/labelLayout.js (layout compartilhado com a prévia)
// - rodar em servidor (http://localhost), não em file://

const SVG_GEN = (() => {
  const MM_PER_PT = 0.3527777778;

  // Para classificar slots (pela largura da faca em mm)
  const CUT = {
    P: { wMm: 39.0, hMm: 10.0 },
    G: { wMm: 75.0, hMm: 40.0 },
  };

  // Cache
  const cache = {
    font: null,
    facaText: new Map(),     // tipo -> string
    slots: new Map(),        // tipo -> {page, slots[]}
    imgDataUrl: new Map(),   // url -> dataURL
  };

  function parseLength(str) {
    // retorna {value, unit} onde unit pode ser 'mm','pt','px','' etc.
    const m = String(str || '').trim().match(/^([0-9.+-eE]+)\s*([a-z%]*)$/);
    if (!m) return { value: NaN, unit: '' };
    return { value: parseFloat(m[1]), unit: (m[2] || '').toLowerCase() };
  }

  function lengthToMm(lenStr, pxToMm = null) {
    const { value, unit } = parseLength(lenStr);
    if (!isFinite(value)) return NaN;
    if (unit === 'mm') return value;
    if (unit === 'cm') return value * 10;
    if (unit === 'in') return value * 25.4;
    if (unit === 'pt') return value * MM_PER_PT;
    if (unit === 'px' || unit === '') {
      // px depende do SVG; se pxToMm foi calculado, usa. Se não, assume 96dpi (~0.264583mm)
      const fallback = 25.4 / 96;
      return value * (pxToMm ?? fallback);
    }
    // outros: usa fallback
    const fallback = 25.4 / 96;
    return value * fallback;
  }

  function mmToDocUnits(mm, unitPerMm) {
    return mm * unitPerMm;
  }

  async function loadFont(fontUrl = 'assets/fonts/Inter-Bold.ttf') {
    if (cache.font) return cache.font;
    if (typeof opentype === 'undefined') {
      throw new Error('opentype.js não carregou. Recarregue a página.');
    }
    cache.font = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Timeout ao carregar fonte')), 20000);
      opentype.load(fontUrl, (err, font) => {
        clearTimeout(t);
        if (err) reject(err);
        else resolve(font);
      });
    });
    return cache.font;
  }

  function yieldUi() {
    return new Promise(r => setTimeout(r, 0));
  }

  async function fetchText(url) {
    if (cache.facaText.has(url)) return cache.facaText.get(url);
    const t = await fetch(url).then(r => {
      if (!r.ok) throw new Error(`Falha ao carregar: ${url} (${r.status})`);
      return r.text();
    });
    cache.facaText.set(url, t);
    return t;
  }

  async function fetchAsDataURL(url) {
    if (!url) return null;
    if (cache.imgDataUrl.has(url)) return cache.imgDataUrl.get(url);

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao carregar imagem: ${url} (${res.status})`);
    const blob = await res.blob();

    const dataUrl = await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.readAsDataURL(blob);
    });

    cache.imgDataUrl.set(url, dataUrl);
    return dataUrl;
  }

  function createHiddenSvgContainer(svgText) {
    // Injeta SVG no DOM para poder usar getBBox()
    const wrap = document.createElement('div');
    wrap.style.position = 'fixed';
    wrap.style.left = '-10000px';
    wrap.style.top = '-10000px';
    wrap.style.width = '1px';
    wrap.style.height = '1px';
    wrap.style.overflow = 'hidden';
    wrap.style.opacity = '0';
    wrap.innerHTML = svgText;
    document.body.appendChild(wrap);

    const svgEl = wrap.querySelector('svg');
    if (!svgEl) {
      wrap.remove();
      throw new Error('SVG inválido: não encontrei <svg>.');
    }
    return { wrap, svgEl };
  }

  function getSvgPageInfo(svgEl) {
    // Tenta deduzir escala e unidades
    const vb = (svgEl.getAttribute('viewBox') || '').trim();
    const wAttr = svgEl.getAttribute('width') || '';
    const hAttr = svgEl.getAttribute('height') || '';

    const vbParts = vb ? vb.split(/\s+|,/).map(Number) : null;
    const viewBox = (vbParts && vbParts.length === 4 && vbParts.every(n => isFinite(n)))
      ? { x: vbParts[0], y: vbParts[1], w: vbParts[2], h: vbParts[3] }
      : null;

    // Se width/height tem unidade (pt/mm/px), convertemos para mm e deduzimos unitPerMm
    const widthMm = wAttr ? lengthToMm(wAttr) : NaN;
    const heightMm = hAttr ? lengthToMm(hAttr) : NaN;

    // “document units” = unidade do viewBox (geralmente coincide com pt quando convertido de PDF)
    // unitPerMm = (viewBoxWidthUnits / widthMm)
    let unitPerMm = null;
    let pageUnitsW = null;
    let pageUnitsH = null;

    if (viewBox && isFinite(widthMm) && widthMm > 0) {
      unitPerMm = viewBox.w / widthMm;
      pageUnitsW = viewBox.w;
      pageUnitsH = viewBox.h;
    } else if (viewBox) {
      // fallback: assume que unidades do viewBox são pt
      unitPerMm = 1 / MM_PER_PT; // pt por mm
      pageUnitsW = viewBox.w;
      pageUnitsH = viewBox.h;
    } else {
      // Sem viewBox: usa getBBox do próprio svg (último recurso)
      const bb = svgEl.getBBox();
      unitPerMm = 1 / MM_PER_PT;
      pageUnitsW = bb.width;
      pageUnitsH = bb.height;
    }

    return {
      viewBox,
      unitPerMm,
      pageUnitsW,
      pageUnitsH,
      widthAttr: wAttr,
      heightAttr: hAttr
    };
  }

  function extractSlotsFromFaca(svgEl, unitPerMm) {
    const shapes = [...svgEl.querySelectorAll('rect, path, polygon, polyline')];
    const candidates = [];

    for (const el of shapes) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      let bb_raw;
      try { bb_raw = el.getBBox(); } catch { continue; }
      if (!bb_raw || bb_raw.width <= 0 || bb_raw.height <= 0) continue;

      // Preferências por atributos diretos (mais preciso que getBBox)
      let bx = bb_raw.x, by = bb_raw.y, bw = bb_raw.width, bh = bb_raw.height;
      if (el.tagName === 'rect') {
        const ax = parseFloat(el.getAttribute('x'));
        const ay = parseFloat(el.getAttribute('y'));
        const aw = parseFloat(el.getAttribute('width'));
        const ah = parseFloat(el.getAttribute('height'));
        if (isFinite(ax)) bx = ax;
        if (isFinite(ay)) by = ay;
        if (isFinite(aw)) bw = aw;
        if (isFinite(ah)) bh = ah;
      }

      if (bw > 0.95 * svgEl.viewBox.baseVal.width && bh > 0.2 * svgEl.viewBox.baseVal.height) continue;

      const wMm = bw / unitPerMm;
      const hMm = bh / unitPerMm;
      const near = (a, b, tol) => Math.abs(a - b) <= tol;

      const isP = near(wMm, CUT.P.wMm, 2.0) && near(hMm, CUT.P.hMm, 2.0);
      const isG = near(wMm, CUT.G.wMm, 3.0) && near(hMm, CUT.G.hMm, 3.0);

      if (!isP && !isG) continue;

      candidates.push({
        x: bx,
        y: by,
        w: bw,
        h: bh,
        tipo: isP ? 'P' : 'G'
      });
    }

    candidates.sort((a, b) => (a.y - b.y) || (a.x - b.x));

    const out = [];
    const seen = new Set();
    for (const s of candidates) {
      const k = `${s.x.toFixed(2)}_${s.y.toFixed(2)}_${s.w.toFixed(2)}_${s.h.toFixed(2)}_${s.tipo}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
    return out;
  }

  // Todos os <rect> da faca em mm (para desenhar a faca vetorial na pág. 2 do PDF).
  function extractFacaRectsMm(svgEl, page) {
    const ox = page.viewBox ? page.viewBox.x : 0;
    const oy = page.viewBox ? page.viewBox.y : 0;
    const k = page.unitPerMm;
    const out = [];
    svgEl.querySelectorAll('rect').forEach(r => {
      const n = (a) => parseFloat(r.getAttribute(a));
      const x = n('x'), y = n('y'), w = n('width'), h = n('height');
      if (![x, y, w, h].every(isFinite) || w <= 0 || h <= 0) return;
      const rx = isFinite(n('rx')) ? n('rx') : (isFinite(n('ry')) ? n('ry') : 0);
      const ry = isFinite(n('ry')) ? n('ry') : rx;
      out.push({ x: (x - ox) / k, y: (y - oy) / k, w: w / k, h: h / k, rx: rx / k, ry: ry / k });
    });
    return out;
  }

  function buildSvgHeader({ viewBox, widthAttr, heightAttr }) {
    // Identidade visual 1:1 com a faca
    const w = widthAttr || '310mm';
    const h = heightAttr || '430mm';

    const vb = viewBox
      ? `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`
      : `0 0 310 430`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${w}"
     height="${h}"
     viewBox="${vb}"
     xml:space="preserve">
`;
  }

  function escapeXml(s) {
    return String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
  }

  async function getSlots(tipoCartela) {
    if (cache.slots.has(tipoCartela)) return cache.slots.get(tipoCartela);

    const facaUrl = `assets/facas/faca_${tipoCartela.toLowerCase()}.svg`;
    const svgText = await fetchText(facaUrl);

    // Espera 1 frame para o SVG hidden layoutar (getBBox mais estável)
    await yieldUi();

    const { wrap, svgEl } = createHiddenSvgContainer(svgText);
    try {
      // Garante que exista viewBox para getBBox ficar coerente
      if (!svgEl.getAttribute('viewBox')) {
        const bb = svgEl.getBBox();
        svgEl.setAttribute('viewBox', `0 0 ${bb.width} ${bb.height}`);
      }

      // Força layout
      void svgEl.getBoundingClientRect();
      await yieldUi();

      const page = getSvgPageInfo(svgEl);
      const slots = extractSlotsFromFaca(svgEl, page.unitPerMm);
      const facaRects = extractFacaRectsMm(svgEl, page);

      const result = { page, slots, facaRects, facaUrl, facaText: svgText };
      cache.slots.set(tipoCartela, result);
      return result;
    } finally {
      wrap.remove();
    }
  }

  async function gerarSvgsCartela({
    tipoCartela,          // "P" | "G" | "MIX"
    textoP,
    textoG,
    corHex,               // "#RRGGBB"
    personagemId,         // id do personagem selecionado (opcional)
    personagemUrl,        // caminho da imagem (opcional) ex: "assets/personagens/sonic.png"
    fixarImagem = true,   // embed base64
    fontUrl = 'assets/fonts/Inter-Bold.ttf',
    onProgress = null,    // (pct, msg) => void
  }) {
    const report = (pct, msg) => {
      if (typeof onProgress === 'function') onProgress(pct, msg);
    };

    report(5, 'Lendo faca…');
    const { page, slots, facaRects, facaText } = await getSlots(tipoCartela);
    if (!slots.length) {
      throw new Error(`Nenhum slot encontrado na faca ${tipoCartela}.`);
    }

    report(15, 'Carregando fonte…');
    const font = await loadFont(fontUrl);

    const unitPerMm = page.unitPerMm;

    // Cabeçalho com tamanho exatamente igual à faca (escala 1:1)
    let svgArte = buildSvgHeader(page);

    // Fundo A3 inteiro (sangria) = cor - usando viewBox original
    const bgX = page.viewBox ? page.viewBox.x : 0;
    const bgY = page.viewBox ? page.viewBox.y : 0;
    svgArte += `<rect x="${bgX}" y="${bgY}" width="${page.pageUnitsW}" height="${page.pageUnitsH}" fill="${escapeXml(corHex)}" />\n`;

    // Imagem do personagem — embutida UMA vez (evita SVG de centenas de MB)
    let imgDataUrl = null;
    if (personagemUrl) {
      report(25, 'Carregando personagem…');
      try {
        imgDataUrl = fixarImagem ? await fetchAsDataURL(personagemUrl) : personagemUrl;
      } catch (e) {
        console.warn('Imagem do personagem falhou, seguindo sem ela:', e);
        imgDataUrl = null;
      }
    }

    if (imgDataUrl) {
      // <symbol> + <use width/height> escala certo; <image> direto no defs + use não.
      svgArte += `<defs>\n` +
        `<symbol id="charSym" viewBox="0 0 1 1" preserveAspectRatio="xMidYMid meet">\n` +
        `<image width="1" height="1" preserveAspectRatio="xMidYMid meet" href="${imgDataUrl}" />\n` +
        `</symbol>\n</defs>\n`;
    }

    // Layout compartilhado com a prévia (js/labelLayout.js). Tudo em mm → unidades do SVG.
    const L = window.LABEL_LAYOUT;
    if (!L) throw new Error('labelLayout.js não carregou.');
    const k = unitPerMm;
    const hasImg = !!imgDataUrl;
    const measureMm = (t, sizeMm) => font.getAdvanceWidth(t, sizeMm * k) / k;

    // Texto em path é igual em todos os slots do mesmo tipo/tamanho — calcula 1x (relativo ao slot)
    report(35, `Montando ${slots.length} etiquetas…`);
    const tplCache = {};
    function templateFor(s) {
      const key = `${s.tipo}|${s.w.toFixed(2)}|${s.h.toFixed(2)}`;
      if (tplCache[key]) return tplCache[key];
      const lay = L.compute(s.tipo, hasImg, s.w / k, s.h / k);
      const txt = s.tipo === 'P' ? (textoP || '') : (textoG || textoP || '');
      const fit = L.fitText(txt, lay, measureMm);
      const lines = L.linePositions(fit, lay).map(p => {
        const advMm = measureMm(p.text, fit.size);
        return { text: p.text, x: p.cx - advMm / 2, y: p.baseline };
      });
      tplCache[key] = { lay, fit, lines };
      return tplCache[key];
    }

    const fill = escapeXml(corHex);
    const u = (mm) => (mm * k).toFixed(4);

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const { lay, fit, lines } = templateFor(s);
      const ox = s.x, oy = s.y;
      const X = (mm) => (ox + mm * k).toFixed(4);
      const Y = (mm) => (oy + mm * k).toFixed(4);

      const f = lay.frame;
      svgArte += `<rect x="${X(f.x)}" y="${Y(f.y)}" width="${u(f.w)}" height="${u(f.h)}" ` +
        `rx="${u(f.r)}" ry="${u(f.r)}" fill="#ffffff" stroke="${fill}" stroke-width="${u(f.stroke)}" />\n`;

      if (lay.img) {
        svgArte += `<use href="#charSym" x="${X(lay.img.x)}" y="${Y(lay.img.y)}" ` +
          `width="${u(lay.img.w)}" height="${u(lay.img.h)}" />\n`;
      }

      lines.forEach(ln => {
        const p = font.getPath(ln.text, ox + ln.x * k, oy + ln.y * k, fit.size * k);
        svgArte += `<path d="${p.toPathData(2)}" fill="${fill}" />\n`;
      });

      if (i % 25 === 0) {
        report(35 + Math.round((i / slots.length) * 40), `Etiqueta ${i + 1}/${slots.length}…`);
        await yieldUi();
      }
    }

    svgArte += `</svg>`;

    report(80, 'Arte SVG pronta');
    const svgFaca = forceFacaMagenta(facaText);

    return {
      arteSvgText: svgArte,
      facaSvgText: svgFaca,
      facaRects,
      slotCount: slots.length
    };
  }

  function forceFacaMagenta(svgText) {
    // Força estilos “de faca”: stroke magenta, fill none
    // (não é perfeito para 100% dos SVGs, mas cobre a maioria)
    let out = svgText;

    // remove fills sólidos
    out = out.replaceAll(/fill="[^"]*"/g, 'fill="none"');
    out = out.replaceAll(/fill:\s*[^;"]+/g, 'fill:none');

    // força stroke magenta
    out = out.replaceAll(/stroke="[^"]*"/g, 'stroke="#FF00FF"');
    out = out.replaceAll(/stroke:\s*[^;"]+/g, 'stroke:#FF00FF');

    // se não houver stroke definido, injeta um style global
    if (!/stroke=/.test(out) && !/stroke:/.test(out)) {
      out = out.replace('<svg', '<svg style="stroke:#FF00FF; fill:none"');
    }

    return out;
  }

  function downloadText(filename, text, mime = 'image/svg+xml') {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Pág. 1: arte rasterizada (padrão 300 dpi). Pág. 2 (opcional): faca vetorial em magenta,
  // só como referência/conferência — a gráfica corta com a faca dela (a mesma usada aqui).
  async function downloadSvgAsPdf(svgText, filename, onProgress = null, opts = {}) {
    const { dpi = 300, facaRects = null } = opts;
    if (!window.jspdf) {
      throw new Error('jsPDF não carregou. Recarregue a página.');
    }
    const report = (pct, msg) => {
      if (typeof onProgress === 'function') onProgress(pct, msg);
    };

    const parser = new DOMParser();
    const svgEl = parser.parseFromString(svgText, 'image/svg+xml').querySelector('svg');
    if (!svgEl) throw new Error('SVG inválido para PDF.');

    const wMm = lengthToMm(svgEl.getAttribute('width')) || 310;
    const hMm = lengthToMm(svgEl.getAttribute('height')) || 430;

    report(85, `Rasterizando página (${dpi} dpi)…`);
    const wPx = Math.max(1, Math.round((wMm / 25.4) * dpi));
    const hPx = Math.max(1, Math.round((hMm / 25.4) * dpi));

    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        const t = setTimeout(() => reject(new Error('Timeout ao rasterizar SVG')), 90000);
        im.onload = () => { clearTimeout(t); resolve(im); };
        im.onerror = () => { clearTimeout(t); reject(new Error('Falha ao rasterizar SVG')); };
        im.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = wPx;
      canvas.height = hPx;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, wPx, hPx);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, wPx, hPx);

      report(92, 'Montando PDF…');
      const { jsPDF } = window.jspdf;
      const orientation = wMm > hMm ? 'landscape' : 'portrait';
      const pdf = new jsPDF({ orientation, unit: 'mm', format: [wMm, hMm], compress: true });
      const jpeg = canvas.toDataURL('image/jpeg', 0.95);
      canvas.width = canvas.height = 0; // libera memória
      pdf.addImage(jpeg, 'JPEG', 0, 0, wMm, hMm, undefined, 'FAST');

      if (Array.isArray(facaRects) && facaRects.length) {
        pdf.addPage([wMm, hMm], orientation);
        pdf.setDrawColor(255, 0, 255);
        pdf.setLineWidth(0.1);
        facaRects.forEach(r => pdf.roundedRect(r.x, r.y, r.w, r.h, r.rx, r.ry, 'S'));
        pdf.setFontSize(7);
        pdf.setTextColor(255, 0, 255);
        pdf.text('FACA (referência) — não imprimir', 4, hMm - 3);
      }

      pdf.save(filename);
      report(100, 'PDF baixado');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return {
    gerarSvgsCartela,
    downloadText,
    downloadSvgAsPdf
  };
})();
