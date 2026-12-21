document.addEventListener('DOMContentLoaded', async () => {
  const cfg = window.APP_CONFIG;
  const ordersBody = document.getElementById('ordersBody');
  const balanceAmount = document.getElementById('balanceAmount');
  const pixKey = document.getElementById('pixKey');
  const btnCopyPix = document.getElementById('btnCopyPix');
  const partnerTitle = document.getElementById('partnerTitle');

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
      const loja = await OrdersService.getTenant(user.tenant_id || cfg.TENANT);
      if (loja.pix_key) pixValue = loja.pix_key;
    } catch { /* usa fallback do config */ }
    if (pixKey) pixKey.textContent = pixValue || 'Chave Pix ainda não definida';
    return user;
  }

  btnCopyPix.addEventListener('click', async () => {
    const text = pixValue;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      btnCopyPix.textContent = 'Copiado!';
      setTimeout(() => { btnCopyPix.textContent = 'Copiar chave Pix'; }, 1500);
    } catch {
      alert('Não foi possível copiar. Selecione a chave manualmente.');
    }
  });

  async function refresh(user) {
    const orders = await OrdersService.listOrders({ partnerId: user.partner_id });
    const balance = await OrdersService.partnerBalanceCents(user.partner_id);
    balanceAmount.textContent = money(balance);

    ordersBody.innerHTML = '';
    if (!orders.length) {
      ordersBody.innerHTML = '<tr><td colspan="6">Nenhum pedido ainda. Use “Novo pedido”.</td></tr>';
      return;
    }
    orders.forEach(o => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${esc(o.order_number)}</strong></td>
        <td>${esc(o.customer_name || '—')}</td>
        <td>${esc(o.personagem_nome || '—')}</td>
        <td>${esc(o.texto_p || '—')}</td>
        <td><span class="pill-status ${esc(o.status)}">${esc(o.status)}</span></td>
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
