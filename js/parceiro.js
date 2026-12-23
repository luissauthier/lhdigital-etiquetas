document.addEventListener('DOMContentLoaded', async () => {
  const cfg = window.APP_CONFIG;
  const ordersBody = document.getElementById('ordersBody');
  const balanceAmount = document.getElementById('balanceAmount');
  const pixKey = document.getElementById('pixKey');
  const btnCopyPix = document.getElementById('btnCopyPix');
  const partnerTitle = document.getElementById('partnerTitle');
  const clientLink = document.getElementById('clientLink');

  const esc = Site.esc;
  let pixValue = cfg.PIX_KEY || '';

  function money(cents) {
    return 'R$ ' + ((cents || 0) / 100).toFixed(2).replace('.', ',');
  }

  async function requirePartner() {
    const user = await OrdersService.currentUser();
    if (!user || user.role !== 'partner') {
      location.replace(cfg.path('login.html') + '?next=parceiro');
      return null;
    }
    if (partnerTitle) {
      partnerTitle.textContent = user.partner_name || 'Meu perfil';
    }
    try {
      const [loja, eu] = await Promise.all([
        OrdersService.getTenant(user.tenant_id || cfg.TENANT), OrdersService.myPartner()
      ]);
      if (loja.pix_key) pixValue = loja.pix_key;
      if (eu && eu.code) clientLink.textContent = Site.partnerLink(eu);
      const preco = (c) => { const v = OrdersService.effectivePrice(loja, eu, c); return v ? money(v) : 'a combinar'; };
      document.getElementById('myPrices').textContent =
        `Mista: ${preco('A3 MIX')} · Só pequenas: ${preco('A3 P')} · Só grandes: ${preco('A3 G')}`;
    } catch { /* usa fallback do config */ }
    if (pixKey) pixKey.textContent = pixValue || 'Chave Pix ainda não definida';
    return user;
  }

  function copiar(btn, getText) {
    const original = btn.textContent;
    btn.addEventListener('click', async () => {
      const text = getText();
      if (!text || text === '—') return;
      const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
      btn.textContent = ok ? 'Copiado!' : 'Selecione o texto e copie';
      setTimeout(() => { btn.textContent = original; }, 1800);
    });
  }
  copiar(btnCopyPix, () => pixValue);
  copiar(document.getElementById('btnCopyLink'), () => clientLink.textContent);

  const CARTELAS = { 'A3 MIX': 'Mista', 'A3 P': 'Só pequenas', 'A3 G': 'Só grandes' };
  const waitingStatus = document.getElementById('waitingStatus');

  function renderWaiting(user, orders) {
    const lista = orders.filter(o => o.status === 'aguardando').reverse(); // mais antigo primeiro
    document.getElementById('waitingCard').hidden = !lista.length;
    document.getElementById('waitingCount').textContent = lista.length;
    const box = document.getElementById('waitingList');
    box.innerHTML = '';
    lista.forEach(o => {
      const div = document.createElement('div');
      div.className = 'waiting-order';
      const textos = o.texto_g && o.texto_g !== o.texto_p ? `${o.texto_p} / ${o.texto_g}` : o.texto_p;
      div.innerHTML = `
        <div>
          <strong>${esc(o.customer_name || '—')}</strong> <span class="tag">${esc(o.order_number)} · ${Site.since(o.created_at)}</span>
          <div>Etiqueta: ${esc(textos)} · Tema: ${esc(o.personagem_nome || '—')} · Cartela: ${esc(CARTELAS[o.cartela] || o.cartela)}</div>
          <div class="tag">Você paga ${money(o.amount_cents)}</div>
        </div>
        <div class="waiting-actions">
          ${o.customer_whatsapp ? `<a class="btn secondary" href="https://wa.me/${esc(o.customer_whatsapp)}" target="_blank" rel="noopener">Chamar cliente</a>` : ''}
          <button type="button" class="btn whats" data-approve="1">Mandar produzir</button>
          <button type="button" class="btn secondary btn-danger" data-approve="">Cancelar</button>
        </div>`;
      div.querySelectorAll('[data-approve]').forEach(btn => btn.addEventListener('click', async () => {
        const approve = Boolean(btn.dataset.approve);
        if (!confirm(approve
          ? `Mandar produzir o pedido de ${o.customer_name}? ${money(o.amount_cents)} entra no seu saldo.`
          : `Cancelar o pedido de ${o.customer_name}? Para voltar atrás, só falando com a loja.`)) return;
        const botoes = div.querySelectorAll('button');
        botoes.forEach(b => { b.disabled = true; });
        try {
          await OrdersService.decideOrder(o.id, approve);
          waitingStatus.textContent = `Pedido ${o.order_number} ${approve ? 'enviado para produção.' : 'cancelado.'}`;
          await refresh(user);
        } catch (err) {
          console.error(err);
          waitingStatus.textContent = `Não deu certo: ${err.message || 'verifique a internet'}. Atualize a página e tente de novo.`;
          botoes.forEach(b => { b.disabled = false; });
        }
      }));
      box.appendChild(div);
    });
  }

  async function refresh(user) {
    const orders = await OrdersService.listOrders({ partnerId: user.partner_id });
    const balance = await OrdersService.partnerBalanceCents(user.partner_id);
    balanceAmount.textContent = money(balance);
    renderWaiting(user, orders);

    ordersBody.innerHTML = '';
    if (!orders.length) {
      ordersBody.innerHTML = '<tr><td colspan="7">Nenhum pedido ainda. Use “Novo pedido”.</td></tr>';
      return;
    }
    orders.forEach(o => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${esc(o.order_number)}</strong></td>
        <td>${esc(o.customer_name || '—')}${o.origin === 'link' ? ' <span class="tag">(pelo link)</span>' : ''}</td>
        <td>${o.customer_whatsapp ? `<a href="https://wa.me/${esc(o.customer_whatsapp)}" target="_blank" rel="noopener" style="color:#7dd3fc">${esc(Site.formatPhone(o.customer_whatsapp))}</a>` : '—'}</td>
        <td>${esc(o.personagem_nome || '—')}</td>
        <td>${esc(o.texto_p || '—')}</td>
        <td><span class="pill-status ${esc(o.status)}">${o.status === 'aguardando' ? 'aguardando você' : esc(o.status)}</span></td>
        <td>${money(o.amount_cents)}</td>`;
      ordersBody.appendChild(tr);
    });
  }

  const u = await requirePartner();
  if (u) {
    Site.applyNavHrefs();
    await refresh(u);
  }
});
