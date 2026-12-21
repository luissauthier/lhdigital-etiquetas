document.addEventListener("DOMContentLoaded", () => {
  const cfg = window.APP_CONFIG;

  const CHAR_LIST = [
    { id: "nenhum", nome: "Nenhum", arquivo: null },
    { id: "upload", nome: "Minha imagem", arquivo: null, isUpload: true },
    ...window.CATALOG.ITEMS
  ];

  const el = id => document.getElementById(id);
  const nome = el('nome');
  const corUnica = el('corUnica');
  const chkTextos = el('chkTextos');
  const wrapNomeG = el('wrapNomeG');
  const nomeG = el('nomeG');
  const chkFixarCor = el('chkFixarCor');
  const cartela = el('cartela');
  const canvasP = el('canvasP');
  const canvasG = el('canvasG');
  const btnWhats = el('btnWhats');
  const btnDownload = el('btnDownload');
  const btnReset = el('btnReset');
  const galeria = el('galeria');
  const imgUpload = el('imgUpload');
  const clienteNome = el('clienteNome');
  const valorPedido = el('valorPedido');
  const orderSummary = el('orderSummary');

  let uploadImg = null;
  let uploadInfo = null;
  let uploadFile = null;

  const qs = new URLSearchParams(location.search);
  const personaId = qs.get('personagem');
  const corParam = qs.get('cor');


  let personagemAtual = CHAR_LIST[0];
  let imgCache = {};

  function money(cents) {
    return 'R$ ' + ((cents || 0) / 100).toFixed(2).replace('.', ',');
  }

  let minhaParceria; // undefined = ainda não carregado

  async function atualizarPreco() {
    if (!valorPedido) return;
    try {
      // Parceiro logado: preço dele, na loja dele; senão o preço da loja do site
      if (minhaParceria === undefined) minhaParceria = await OrdersService.myPartner().catch(() => null);
      const tenant = await OrdersService.getTenant(minhaParceria?.tenant_id || cfg.TENANT);
      const cents = OrdersService.effectivePrice(tenant, minhaParceria, cartela.value);
      valorPedido.textContent = cents ? money(cents) : 'A combinar';
    } catch {
      valorPedido.textContent = 'A combinar';
    }
  }

  function montarGaleria() {
    galeria.innerHTML = '';
    CHAR_LIST.forEach((c, i) => {
      const wrap = document.createElement('button');
      wrap.type = 'button';
      wrap.className = 'card-img';
      wrap.setAttribute('data-id', c.id);
      wrap.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
      const imgTag = c.isUpload
        ? `<img alt="Minha imagem" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='120'%3E%3Crect width='100%25' height='100%25' rx='16' ry='16' fill='%230c0f1c' stroke='%235dd4b5'/%3E%3Ctext x='50%25' y='52%25' fill='%23e8eaf6' font-size='28' font-family='Arial' text-anchor='middle'%3E%2B%3C/text%3E%3C/svg%3E">`
        : c.arquivo
          ? `<img alt="${c.nome}" src="assets/personagens/thumbs/${c.arquivo}" loading="lazy">`
          : `<img alt="Nenhum" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='120'%3E%3Crect width='100%25' height='100%25' rx='16' ry='16' fill='%230c0f1c' stroke='%23aab1d1' stroke-dasharray='6%2C6'/%3E%3Cpath d='M20 100 L140 20' stroke='%23aab1d1' stroke-width='10'/%3E%3C/svg%3E">`;
      wrap.innerHTML = `${imgTag}<span>${c.nome}</span>`;
      wrap.addEventListener('click', () => {
        document.querySelectorAll('.card-img').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        wrap.classList.add('active');
        wrap.setAttribute('aria-pressed', 'true');
        personagemAtual = c;
        if (c.isUpload) {
          if (imgUpload) imgUpload.click();
          return;
        }
        limparUpload();
        aplicarCorDoPersonagem(c);
        if (c.arquivo) carregarImagem(c).then(renderAll); else renderAll();
      });
      galeria.appendChild(wrap);
      if (i === 0) wrap.classList.add('active');
    });
  }

  function carregarImagem(c) {
    if (!c.arquivo) return Promise.resolve(null);
    if (imgCache[c.id]) return Promise.resolve(imgCache[c.id]);
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => { imgCache[c.id] = im; res(im); };
      im.onerror = rej;
      im.src = `assets/personagens/${c.arquivo}`;
    });
  }

  function carregarImagemUpload(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => resolve({ im, url });
      im.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Falha ao carregar imagem.'));
      };
      im.src = url;
    });
  }

  function limparUpload() {
    uploadImg = null;
    uploadInfo = null;
    uploadFile = null;
    if (imgUpload) imgUpload.value = '';
  }

  function aplicarCorSePermitido(hex) {
    if (!hex) return;
    if (chkFixarCor && chkFixarCor.checked) return;
    let v = String(hex).trim();
    if (/^[0-9A-Fa-f]{6}$/.test(v)) v = '#' + v;
    if (/^#[0-9A-Fa-f]{6}$/.test(v)) corUnica.value = v;
  }

  function atualizarModoTextos() {
    const ativo = chkTextos.checked;
    wrapNomeG.style.display = ativo ? '' : 'none';
    if (!ativo) nomeG.value = nome.value;
    renderAll();
  }

  chkTextos.addEventListener('change', atualizarModoTextos);
  nome.addEventListener('input', () => {
    if (!chkTextos.checked) nomeG.value = nome.value;
  });

  function aplicarCorDoPersonagem(c) {
    if (chkFixarCor && chkFixarCor.checked) return;
    if (c && c.cor) corUnica.value = c.cor;
  }

  function renderAll() {
    const color = corUnica.value;
    const nomeTxtP = (nome.value || 'Seu Nome').trim();
    const nomeTxtG = (chkTextos.checked ? (nomeG.value || nomeTxtP) : nomeTxtP).trim();
    let img = null;
    if (personagemAtual && personagemAtual.isUpload) img = uploadImg;
    else img = (personagemAtual && personagemAtual.arquivo) ? imgCache[personagemAtual.id] : null;

    PREVIEW.desenhar(canvasP, { tipo: 'P', color, text: nomeTxtP, image: img });
    PREVIEW.desenhar(canvasG, { tipo: 'G', color, text: nomeTxtG, image: img });
  }

  function openWhats(msg) {
    const params = new URLSearchParams();
    // site.js já aplica o WhatsApp da loja (banco) e o override ?zap=
    params.set('phone', String(cfg.WHATSAPP_NUMBER || '').replace(/\D/g, ''));
    params.set('text', msg);
    const url = `https://api.whatsapp.com/send?${params.toString()}`;
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) window.location.href = url;
    else window.open(url, '_blank');
  }

  btnWhats.addEventListener('click', async () => {
    const originalText = btnWhats.innerText;
    try {
      btnWhats.innerText = 'Registrando pedido...';
      btnWhats.disabled = true;

      const personagemNome = (personagemAtual && personagemAtual.isUpload)
        ? `Minha imagem${uploadInfo?.name ? ` — ${uploadInfo.name}` : ''}`
        : (personagemAtual ? personagemAtual.nome : 'Nenhum');

      const nomeP = (nome.value || '—').trim();
      const nomeGtxt = chkTextos.checked ? (nomeG.value || '—').trim() : nomeP;
      let imagePath = null;
      if (personagemAtual?.isUpload) {
        if (!uploadFile) throw new Error('selecione a imagem em "Minha imagem"');
        btnWhats.innerText = 'Enviando imagem...';
        imagePath = await OrdersService.uploadOrderImage(uploadFile);
        btnWhats.innerText = 'Registrando pedido...';
      }

      const order = await OrdersService.createOrder({
        customer_name: (clienteNome?.value || '').trim() || null,
        texto_p: nomeP,
        texto_g: nomeGtxt,
        cartela: cartela.value,
        cor: corUnica.value,
        personagem_id: personagemAtual?.id || null,
        personagem_nome: personagemNome,
        image_path: imagePath
      });

      if (orderSummary) {
        orderSummary.innerHTML = `Pedido <strong>${order.order_number}</strong> registrado` +
          (OrdersService.usingSupabase() ? ' no banco' : ' (modo local/demo)') +
          '. Abrindo WhatsApp…';
      }

      const marca = (await OrdersService.getTenant().catch(() => null))?.name || cfg.BRAND;
      const msgLinhas = [
        `🧾 *Pedido de etiquetas escolares — ${marca}*`,
        '',
        `*Nº do pedido:* ${order.order_number}`,
        '',
        order.customer_name ? `• *Cliente:* ${order.customer_name}` : null,
        `• *Cartela:* ${order.cartela}`,
        chkTextos.checked ? `• *Texto P:* ${nomeP}` : `• *Nome na etiqueta:* ${nomeP}`,
        chkTextos.checked ? `• *Texto G:* ${nomeGtxt}` : null,
        `• *Tema/Personagem:* ${personagemNome}`,
        `• *Cor (texto + borda):* ${corUnica.value}`,
        order.amount_cents ? `• *Valor:* ${money(order.amount_cents)}` : null,
        '',
        '_Pedido registrado no site. O PDF de arte será gerado no admin._'
      ].filter(Boolean);

      openWhats(msgLinhas.join('\n'));
    } catch (err) {
      console.error(err);
      alert(`Não foi possível registrar o pedido: ${err.message || 'erro desconhecido'}.`);
    } finally {
      btnWhats.innerText = originalText;
      btnWhats.disabled = false;
    }
  });

  btnDownload.addEventListener('click', () => {
    const w = Math.max(canvasP.width, canvasG.width);
    const gap = 40;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = canvasP.height + gap + canvasG.height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvasP, (w - canvasP.width) / 2, 0);
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, canvasP.height + gap / 2 - 1, w, 2);
    ctx.drawImage(canvasG, (w - canvasG.width) / 2, canvasP.height + gap);
    const a = document.createElement('a');
    a.download = `previa_${(nome.value || 'etiquetas').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
  });

  btnReset.addEventListener('click', () => {
    limparUpload();
    nome.value = 'João Medeiros da Silva';
    corUnica.value = '#0000FF';
    cartela.value = 'A3 MIX';
    chkTextos.checked = false;
    chkFixarCor.checked = false;
    nomeG.value = nome.value;
    wrapNomeG.style.display = 'none';
    if (clienteNome) clienteNome.value = '';
    document.querySelector('.card-img[data-id="nenhum"]')?.click();
    renderAll();
  });

  imgUpload.addEventListener('change', async () => {
    const file = imgUpload.files && imgUpload.files[0];
    if (!file) return;
    const MAX_MB = 5;
    if (file.size > MAX_MB * 1024 * 1024) {
      alert(`Arquivo muito grande. Envie até ${MAX_MB} MB.`);
      limparUpload();
      document.querySelector('.card-img[data-id="nenhum"]')?.click();
      return;
    }
    try {
      const { im } = await carregarImagemUpload(file);
      uploadImg = im;
      uploadFile = file;
      uploadInfo = { name: file.name, size: file.size, type: file.type, w: im.width, h: im.height };
      const btn = document.querySelector('.card-img[data-id="upload"]');
      if (btn) {
        document.querySelectorAll('.card-img').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        personagemAtual = CHAR_LIST.find(c => c.id === 'upload');
      }
      renderAll();
    } catch {
      alert('Não foi possível carregar a imagem. Tente outro arquivo.');
      limparUpload();
      document.querySelector('.card-img[data-id="nenhum"]')?.click();
    }
  });

  cartela.addEventListener('change', atualizarPreco);
  atualizarPreco();

  [nome, nomeG, corUnica, cartela].forEach(i => {
    i.addEventListener('input', renderAll);
    i.addEventListener('change', renderAll);
  });

  montarGaleria();
  PREVIEW.loadFont().then(renderAll);

  if (personaId) {
    const btn = document.querySelector(`.card-img[data-id="${CSS.escape(personaId)}"]`);
    if (btn) btn.click();
  }
  aplicarCorSePermitido(corParam);
  if (!personaId) renderAll();
});
