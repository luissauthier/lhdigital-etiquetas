// js/previewCanvas.js
// Prévia em canvas usando o MESMO layout do PDF (js/labelLayout.js) e a mesma fonte
// (assets/fonts/calibri-bold.ttf), para a prévia ser fiel ao que é impresso.

const PREVIEW = (() => {
  const PX_PER_MM = 20; // resolução da prévia
  const FONT_FAMILY = 'LH Label';
  const FONT_URL = 'assets/fonts/calibri-bold.ttf';
  const FALLBACK = '"Calibri", "Segoe UI", Arial, sans-serif';

  let fontReady = null;
  function loadFont() {
    if (fontReady) return fontReady;
    if (!('FontFace' in window)) return (fontReady = Promise.resolve(false));
    const ff = new FontFace(FONT_FAMILY, `url(${FONT_URL})`, { weight: '700' });
    fontReady = ff.load()
      .then(f => { document.fonts.add(f); return true; })
      .catch(err => { console.warn('Fonte da prévia não carregou, usando fallback', err); return false; });
    return fontReady;
  }

  function fontCss(sizePx) {
    return `700 ${sizePx}px "${FONT_FAMILY}", ${FALLBACK}`;
  }

  function roundRect(ctx, x, y, w, h, rx, ry = rx) {
    rx = Math.min(rx, w / 2);
    ry = Math.min(ry, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rx, y);
    ctx.lineTo(x + w - rx, y);
    ctx.ellipse(x + w - rx, y + ry, rx, ry, 0, -Math.PI / 2, 0);
    ctx.lineTo(x + w, y + h - ry);
    ctx.ellipse(x + w - rx, y + h - ry, rx, ry, 0, 0, Math.PI / 2);
    ctx.lineTo(x + rx, y + h);
    ctx.ellipse(x + rx, y + h - ry, rx, ry, 0, Math.PI / 2, Math.PI);
    ctx.lineTo(x, y + ry);
    ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
    ctx.closePath();
  }

  // tipo: 'P' | 'G'
  function desenhar(canvas, { tipo, color, text, image }) {
    const L = window.LABEL_LAYOUT;
    const lay = L.compute(tipo, !!image);
    const k = PX_PER_MM;
    const W = Math.round(lay.cut.w * k);
    const H = Math.round(lay.cut.h * k);
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // Formato do corte (o adesivo depois de cortado)
    ctx.save();
    roundRect(ctx, 0, 0, W, H, lay.cut.rx * k, lay.cut.ry * k);
    ctx.clip();

    // Fundo = cor (sangria, igual ao PDF)
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);

    // Moldura branca com traço colorido
    const f = lay.frame;
    roundRect(ctx, f.x * k, f.y * k, f.w * k, f.h * k, f.r * k);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = f.stroke * k;
    ctx.strokeStyle = color;
    ctx.stroke();

    // Imagem: "contain" centralizada no box (igual ao preserveAspectRatio xMidYMid meet)
    if (image && lay.img) {
      const b = lay.img;
      const iw = image.naturalWidth || image.width;
      const ih = image.naturalHeight || image.height;
      const r = Math.min((b.w * k) / iw, (b.h * k) / ih);
      const dw = iw * r, dh = ih * r;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, b.x * k + (b.w * k - dw) / 2, b.y * k + (b.h * k - dh) / 2, dw, dh);
    }

    // Texto
    const measure = (t, sizeMm) => {
      ctx.font = fontCss(sizeMm * k);
      return ctx.measureText(t).width / k;
    };
    const fit = L.fitText(text, lay, measure);
    ctx.font = fontCss(fit.size * k);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    L.linePositions(fit, lay).forEach(p => ctx.fillText(p.text, p.cx * k, p.baseline * k));

    ctx.restore();
  }

  return { desenhar, loadFont, PX_PER_MM };
})();
