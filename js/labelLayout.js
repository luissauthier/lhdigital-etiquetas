/* Layout único da etiqueta, em milímetros.
   Usado pela prévia (previewCanvas.js) e pelo PDF de produção (svgGenerator.js),
   para que o que o cliente vê seja o que sai impresso.

   Origem (0,0) = canto superior esquerdo do corte da faca. */
window.LABEL_LAYOUT = (() => {
  // Corte da faca (medido nos SVGs em assets/facas): retângulo + raio do canto
  const CUT = {
    P: { w: 39.0, h: 10.0, rx: 1.59, ry: 1.70 },
    G: { w: 75.0, h: 40.0, rx: 3.00, ry: 3.00 }
  };

  // Área segura (moldura branca), centrada no corte
  const SAFE = {
    P: { w: 37.5, h: 8.5 },
    G: { w: 72.0, h: 37.0 }
  };

  const STYLE = {
    P: { radius: 1.8, stroke: 0.45, padRatio: 0.10, fontStart: 2.9, fontMin: 2.0, maxLines: 2 },
    G: { radius: 4.0, stroke: 1.6, padRatio: 0.08, fontStart: 5.5, fontMin: 3.5, maxLines: 3 }
  };

  const LINE_HEIGHT = 1.12;
  const BASELINE = 0.8; // baseline da 1ª linha = topo + lh * 0.8

  // cutW/cutH: tamanho real do slot (PDF usa o slot da faca; prévia usa CUT)
  function compute(tipo, hasImg, cutW = CUT[tipo].w, cutH = CUT[tipo].h) {
    const st = STYLE[tipo];
    const safe = SAFE[tipo];
    const sx = (cutW - safe.w) / 2;
    const sy = (cutH - safe.h) / 2;

    const padding = Math.min(safe.w, safe.h) * st.padRatio + st.stroke;
    const inner = {
      x: sx + padding,
      y: sy + padding,
      w: safe.w - padding * 2,
      h: safe.h - padding * 2
    };

    let img = null;
    if (hasImg) {
      if (tipo === 'G') {
        const w = inner.w * 0.32;
        const h = inner.h * 0.85;
        img = { x: inner.x, y: inner.y + (inner.h - h) / 2, w, h };
      } else {
        img = { x: inner.x, y: inner.y, w: inner.h * 1.2, h: inner.h };
      }
    }

    const gap = hasImg ? (tipo === 'G' ? inner.w * 0.04 : padding * 0.8) : 0;
    const textX = inner.x + (img ? img.w + gap : 0);
    const text = {
      x: textX,
      y: inner.y,
      w: inner.w - (img ? img.w + gap : 0),
      h: inner.h
    };
    text.cx = text.x + text.w / 2;
    text.cy = text.y + text.h / 2;

    return {
      tipo,
      cut: { w: cutW, h: cutH, rx: CUT[tipo].rx, ry: CUT[tipo].ry },
      // moldura: retângulo do traço (já descontado meio traço para ficar dentro da área segura)
      frame: {
        x: sx + st.stroke / 2,
        y: sy + st.stroke / 2,
        w: safe.w - st.stroke,
        h: safe.h - st.stroke,
        r: Math.max(0, st.radius - st.stroke / 2),
        stroke: st.stroke
      },
      inner,
      img,
      text,
      font: { start: st.fontStart, min: st.fontMin, maxLines: st.maxLines, lineHeight: LINE_HEIGHT }
    };
  }

  function wrap(text, maxW, size, measure) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (measure(test, size) <= maxW) line = test;
      else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // measure(texto, tamanhoMm) -> largura em mm
  function fitText(text, layout, measure) {
    const { start, min, maxLines, lineHeight } = layout.font;
    const box = layout.text;
    const STEP = 0.05;
    for (let size = start; size >= min - 1e-9; size -= STEP) {
      const lines = wrap(text, box.w, size, measure);
      const widest = Math.max(...lines.map(l => measure(l, size)));
      const height = lines.length * size * lineHeight;
      if (lines.length <= maxLines && widest <= box.w && height <= box.h) {
        return { size, lines };
      }
    }
    // Não coube nem no mínimo: usa o mínimo e corta nas linhas máximas
    return { size: min, lines: wrap(text, box.w, min, measure).slice(0, maxLines) };
  }

  // Posição (baseline) de cada linha, centrada no box de texto
  function linePositions(fit, layout) {
    const lh = fit.size * layout.font.lineHeight;
    const totalH = lh * fit.lines.length;
    const top = layout.text.cy - totalH / 2 + lh * BASELINE;
    return fit.lines.map((ln, i) => ({ text: ln, cx: layout.text.cx, baseline: top + i * lh }));
  }

  return { CUT, SAFE, STYLE, compute, fitText, linePositions };
})();
