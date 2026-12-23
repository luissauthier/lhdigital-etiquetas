/* Página de pedido (etiquetas.html). O preço nunca aparece aqui: quem combina o valor é a loja
   ou o parceiro. O servidor grava o valor de referência no pedido. */
document.addEventListener('DOMContentLoaded', () => {
  const cfg = window.APP_CONFIG;
  const { esc, formatPhone } = Site;
  const el = id => document.getElementById(id);

  const form = el('orderForm');
  const nome = el('nome');
  const nomeG = el('nomeG');
  const chkTextos = el('chkTextos');
  const corUnica = el('corUnica');
  const btnCorTema = el('btnCorTema');
  const canvasP = el('canvasP');
  const canvasG = el('canvasG');
  const galeria = el('galeria');
  const busca = el('temaBusca');
  const categoria = el('temaCategoria');
  const btnVerTodos = el('btnVerTodos');
  const imgUpload = el('imgUpload');
  const clienteNome = el('clienteNome');
  const clienteWhats = el('clienteWhats');
  const btnEnviar = el('btnEnviar');

  const COR_PADRAO = '#0000ff';
  const VISIVEIS = 12; // temas mostrados antes de "Ver todos"
  const UPLOAD = { id: 'upload', nome: 'Minha imagem' };
  const NENHUM = { id: 'nenhum', nome: 'Sem imagem' };
  const CARTELAS = {
    'A3 MIX': 'Mista (120 pequenas + 12 grandes)',
    'A3 P': 'Só pequenas (225 etiquetas)',
    'A3 G': 'Só grandes (27 etiquetas)'
  };

  let tema = NENHUM;
  let upload = null;      // { file, img, url }
  let corManual = false;  // cliente mexeu na cor: trocar de tema não muda mais
  let verTodos = false;
  const imagens = {};

  const cartela = () => form.elements.cartela.value;
  const outroTexto = () => cartela() === 'A3 MIX' && chkTextos.checked;

  /* ---- Temas ---- */

  const semAcento = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  categoria.innerHTML = '<option value="">Todas as categorias</option>' +
    [...new Set(CATALOG.ITEMS.map(i => i.segmento))].map(s => `<option>${esc(s)}</option>`).join('');

  function renderGaleria() {
    const termo = semAcento(busca.value.trim());
    const filtrando = Boolean(termo || categoria.value);
    const achados = CATALOG.ITEMS.filter(i =>
      (!categoria.value || i.segmento === categoria.value) &&
      (!termo || semAcento([i.nome, i.segmento, ...i.tags].join(' ')).includes(termo)));

    let lista = filtrando ? achados : [UPLOAD, NENHUM, ...achados];
    const cortar = !filtrando && !verTodos;
    if (cortar) {
      lista = lista.slice(0, VISIVEIS);
      if (!lista.includes(tema)) lista[VISIVEIS - 1] = tema; // o escolhido sempre aparece
    }

    galeria.innerHTML = lista.map(i => {
      const figura = i === UPLOAD
        ? (upload ? `<img src="${esc(upload.url)}" alt="">` : '<span class="theme-icon" aria-hidden="true">＋</span>')
        : i === NENHUM
          ? '<span class="theme-icon" aria-hidden="true">Aa</span>'
          : `<img src="${esc(CATALOG.thumbUrl(i.id))}" alt="" loading="lazy">`;
      return `<button type="button" class="theme" data-id="${esc(i.id)}" aria-pressed="${i === tema}">${figura}<span>${esc(i.nome)}</span></button>`;
    }).join('') || '<p class="field-help">Nenhum tema encontrado. Você também pode usar a sua própria imagem.</p>';

    btnVerTodos.hidden = filtrando;
    btnVerTodos.textContent = verTodos ? 'Mostrar menos' : `Ver todos os ${CATALOG.ITEMS.length} temas`;
  }

  function escolherTema(novo) {
    tema = novo;
    erro('erroTema', '');
    galeria.querySelectorAll('.theme').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === tema.id)));
    if (!corManual) corUnica.value = tema.cor || COR_PADRAO;
    atualizarBotaoCor();
    render();
    if (tema !== UPLOAD && tema !== NENHUM && !imagens[tema.id]) {
      const im = new Image();
      im.onload = () => { imagens[novo.id] = im; render(); };
      im.onerror = () => { if (tema === novo) erro('erroTema', 'Não foi possível carregar este tema. Verifique a internet e tente de novo.'); };
      im.src = CATALOG.imageUrl(novo.id);
    }
  }

  galeria.addEventListener('click', (e) => {
    const b = e.target.closest('.theme');
    if (!b) return;
    // "Minha imagem" só vira o tema depois que um arquivo for escolhido
    if (b.dataset.id === 'upload') imgUpload.click();
    else escolherTema(b.dataset.id === 'nenhum' ? NENHUM : CATALOG.get(b.dataset.id));
  });
  busca.addEventListener('input', renderGaleria);
  categoria.addEventListener('change', renderGaleria);
  btnVerTodos.addEventListener('click', () => { verTodos = !verTodos; renderGaleria(); });

  imgUpload.addEventListener('change', () => {
    const file = imgUpload.files[0];
    imgUpload.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return erro('erroTema', 'Use uma imagem PNG, JPG ou WEBP.');
    if (file.size > 5 * 1024 * 1024) return erro('erroTema', 'Imagem muito grande. Envie um arquivo de até 5 MB.');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (upload) URL.revokeObjectURL(upload.url);
      upload = { file, img, url };
      escolherTema(UPLOAD);
      renderGaleria();
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro('erroTema', 'Não foi possível abrir esta imagem. Tente outro arquivo.'); };
    img.src = url;
  });

  /* ---- Cor ---- */

  function atualizarBotaoCor() {
    btnCorTema.hidden = !corManual || corUnica.value === (tema.cor || COR_PADRAO).toLowerCase();
  }
  corUnica.addEventListener('input', () => { corManual = true; atualizarBotaoCor(); render(); });
  btnCorTema.addEventListener('click', () => {
    corManual = false;
    corUnica.value = tema.cor || COR_PADRAO;
    atualizarBotaoCor();
    render();
  });

  /* ---- Prévia ---- */

  function render() {
    const image = tema === UPLOAD ? upload && upload.img : imagens[tema.id] || null;
    const color = corUnica.value;
    const textoP = nome.value.trim() || 'Seu nome aqui';
    const textoG = (outroTexto() && nomeG.value.trim()) || textoP;
    PREVIEW.desenhar(canvasP, { tipo: 'P', color, text: textoP, image });
    PREVIEW.desenhar(canvasG, { tipo: 'G', color, text: textoG, image });
    el('previewP').hidden = cartela() === 'A3 G';
    el('previewG').hidden = cartela() === 'A3 P';
    el('campoTextos').hidden = cartela() !== 'A3 MIX';
    el('wrapNomeG').hidden = !outroTexto();
  }
  [nome, nomeG, chkTextos].forEach(i => i.addEventListener('input', render));
  form.querySelectorAll('[name=cartela]').forEach(i => i.addEventListener('change', render));

  /* ---- Validação ---- */

  function erro(id, msg) {
    const p = el(id);
    p.textContent = msg;
    p.hidden = !msg;
    const campo = form.querySelector(`[aria-describedby~="${id}"]`);
    if (campo) campo.setAttribute('aria-invalid', String(Boolean(msg)));
  }

  const CAMPOS = [
    [nome, 'erroNome', () => (nome.value.trim() ? '' : 'Escreva o nome que vai na etiqueta.')],
    [nomeG, 'erroNomeG', () => (!outroTexto() || nomeG.value.trim() ? '' : 'Escreva o texto das etiquetas grandes ou desmarque a opção acima.')],
    [clienteNome, 'erroCliente', () => (clienteNome.value.trim() ? '' : 'Informe o nome.')],
    [clienteWhats, 'erroWhats', () => (OrdersService.normalizePhone(clienteWhats.value) ? '' : 'Informe um WhatsApp com DDD. Ex.: (51) 99999-9999')]
  ];
  CAMPOS.forEach(([campo, id, checar]) => {
    campo.addEventListener('input', () => { if (!el(id).hidden) erro(id, checar()); });
    // Enter no meio do formulário não envia o pedido
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); } });
  });
  clienteWhats.addEventListener('blur', () => {
    const tel = OrdersService.normalizePhone(clienteWhats.value);
    if (tel) clienteWhats.value = formatPhone(tel);
  });

  function validar() {
    let primeiro = null;
    CAMPOS.forEach(([campo, id, checar]) => {
      const msg = checar();
      erro(id, msg);
      if (msg && !primeiro) primeiro = campo;
    });
    if (primeiro) {
      primeiro.focus({ preventScroll: true });
      primeiro.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return !primeiro;
  }

  /* ---- Envio ---- */

  let ultimaPrevia = '';

  function imagemDaPrevia() {
    const partes = [cartela() !== 'A3 G' && canvasP, cartela() !== 'A3 P' && canvasG].filter(Boolean);
    const margem = 40;
    const out = document.createElement('canvas');
    out.width = Math.max(...partes.map(c => c.width)) + margem * 2;
    out.height = partes.reduce((h, c) => h + c.height + margem, margem);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    let y = margem;
    partes.forEach(c => { ctx.drawImage(c, (out.width - c.width) / 2, y); y += c.height + margem; });
    return out.toDataURL('image/png');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btnEnviar.disabled || !validar()) return;
    erro('erroEnvio', '');
    btnEnviar.disabled = true;
    try {
      await Site.ready;
      let image_path = null;
      if (tema === UPLOAD) {
        btnEnviar.textContent = 'Enviando a imagem…';
        image_path = await OrdersService.uploadOrderImage(upload.file);
      }
      btnEnviar.textContent = 'Enviando o pedido…';
      const texto_p = nome.value.trim();
      const texto_g = outroTexto() ? nomeG.value.trim() : texto_p;
      const pedido = {
        customer_name: clienteNome.value.trim(),
        customer_whatsapp: OrdersService.normalizePhone(clienteWhats.value),
        texto_p, texto_g,
        cartela: cartela(),
        cor: corUnica.value,
        personagem_id: tema.id,
        personagem_nome: tema === UPLOAD ? `Minha imagem — ${upload.file.name}`.slice(0, 200) : tema.nome,
        image_path
      };
      const order = await OrdersService.createOrder(pedido);
      mostrarConfirmacao({ ...pedido, order_number: order.order_number });
    } catch (err) {
      console.error(err);
      erro('erroEnvio', `O pedido não foi enviado: ${err.message || 'verifique a internet'}. Seus dados continuam aqui, tente de novo.`);
    } finally {
      btnEnviar.disabled = false;
      btnEnviar.textContent = 'Enviar pedido';
    }
  });

  function mostrarConfirmacao(p) {
    const linhas = [
      ['Cliente', p.customer_name],
      ['WhatsApp', formatPhone(p.customer_whatsapp)],
      ['Cartela', CARTELAS[p.cartela]],
      ...(p.texto_g === p.texto_p
        ? [['Nome na etiqueta', p.texto_p]]
        : [['Etiquetas pequenas', p.texto_p], ['Etiquetas grandes', p.texto_g]]),
      ['Tema', p.personagem_nome]
    ];
    const marca = document.querySelector('[data-brand]')?.textContent || document.title.split(' — ')[0];
    const atendente = cfg.PARTNER ? cfg.PARTNER.name : marca;

    el('doneNumero').textContent = p.order_number;
    el('doneResumo').innerHTML = linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    el('doneTexto').textContent = parceiroLogado
      ? 'O pedido já aparece no seu painel, em "Seus pedidos".'
      : `${atendente} vai chamar você no WhatsApp para combinar o valor e a entrega. Se preferir, chame agora:`;
    ultimaPrevia = imagemDaPrevia();
    el('donePreview').src = ultimaPrevia;

    const msg = [
      `*Pedido de etiquetas escolares ${p.order_number}*`, '',
      ...linhas.map(([k, v]) => `*${k}:* ${v}`)
    ].join('\n');
    el('doneWhats').href = `https://api.whatsapp.com/send?${new URLSearchParams({ phone: String(cfg.WHATSAPP_NUMBER || '').replace(/\D/g, ''), text: msg })}`;

    form.hidden = true;
    el('orderIntro').hidden = true;
    el('orderDone').hidden = false;
    window.scrollTo(0, 0);
    el('orderDone').focus({ preventScroll: true });
  }

  el('btnBaixar').addEventListener('click', () => {
    const a = document.createElement('a');
    a.download = `etiquetas_${el('doneNumero').textContent}.png`;
    a.href = ultimaPrevia;
    a.click();
  });

  // Outro pedido (ex.: irmão): mantém tema, cor e contato; limpa só os nomes da etiqueta
  el('btnOutro').addEventListener('click', () => {
    nome.value = '';
    nomeG.value = '';
    chkTextos.checked = false;
    if (parceiroLogado) { clienteNome.value = ''; clienteWhats.value = ''; }
    form.hidden = false;
    el('orderIntro').hidden = false;
    el('orderDone').hidden = true;
    render();
    window.scrollTo(0, 0);
  });

  /* ---- Início ---- */

  let parceiroLogado = null;
  OrdersService.myPartner().catch(() => null).then(p => {
    parceiroLogado = p;
    if (!p) return;
    // Parceiro digitando o pedido de um cliente
    el('ownOrderNote').hidden = false;
    el('ownOrderNote').innerHTML = `Pedido em nome de <strong>${esc(p.name)}</strong>`;
    el('tituloContato').textContent = 'Dados do cliente';
    el('labelCliente').textContent = 'Nome do cliente';
    el('labelWhats').textContent = 'WhatsApp do cliente';
  });

  const qs = new URLSearchParams(location.search);
  const inicial = CATALOG.ITEMS.find(i => i.id === qs.get('personagem'));
  escolherTema(inicial || NENHUM);
  renderGaleria();
  PREVIEW.loadFont().then(render);
});
