document.addEventListener('DOMContentLoaded', async () => {
  const cfg = window.APP_CONFIG;
  const ordersBody = document.getElementById('ordersBody');
  const filterStatus = document.getElementById('filterStatus');
  const filterTenant = document.getElementById('filterTenant');
  const detailBox = document.getElementById('orderDetail');
  const modeBadge = document.getElementById('modeBadge');

  const esc = Site.esc;
  const safeColor = (c) => (/^#[0-9A-Fa-f]{6}$/.test(String(c || '')) ? c : '#000000');
  let selectedId = null;
  let me = null;
  let tenants = [];
  const tenantName = (id) => (tenants.find(t => t.id === id)?.name) || id || '—';

  // Nome do parceiro do pedido. Quem não tem permissão de parceiros vê só que existe um.
  let partnerNames = new Map();
  const partnerName = (o) => (o.partner_id ? partnerNames.get(o.partner_id) || 'Parceiro' : '—');
  const ORIGINS = { site: 'Cliente, direto no site', link: 'Cliente, pelo link do parceiro', parceiro: 'Parceiro, pelo painel dele' };

  const statusText = (o) => (o.status === 'aguardando' ? `aguardando parceiro · ${Site.since(o.created_at)}` : o.status);

  function money(cents) {
    return 'R$ ' + ((cents || 0) / 100).toFixed(2).replace('.', ',');
  }

  async function requireAdmin() {
    const user = await OrdersService.currentUser();
    me = user;
    if (!user || user.role !== 'admin') {
      location.replace(cfg.path('login.html') + '?next=admin');
      return null;
    }
    if (modeBadge) {
      modeBadge.textContent = OrdersService.usingSupabase() ? 'Supabase' : 'Demo local';
    }
    return user;
  }

  filterStatus.addEventListener('change', refresh);
  filterTenant.addEventListener('change', refresh);

  async function refresh() {
    const status = filterStatus.value || null;
    const tenantId = filterTenant.hidden ? null : (filterTenant.value || null);
    const orders = (await OrdersService.listOrders({ status: status || undefined, tenantId }))
      .filter(o => me.is_super || me.tenant_ids.includes(o.tenant_id || 'lhdigital'));
    ordersBody.innerHTML = '';
    if (!orders.length) {
      ordersBody.innerHTML = '<tr><td colspan="8">Nenhum pedido.</td></tr>';
      detailBox.innerHTML = '<p class="note">Selecione um pedido na lista.</p>';
      return;
    }
    orders.forEach(o => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      tr.innerHTML = `
        <td><strong>${esc(o.order_number)}</strong></td>
        <td>${esc(tenantName(o.tenant_id || 'lhdigital'))}</td>
        <td>${esc(o.customer_name || '—')}</td>
        <td>${esc(partnerName(o))}</td>
        <td>${esc(o.personagem_nome || '—')}</td>
        <td>${esc(o.texto_p || '—')}</td>
        <td><span class="pill-status ${esc(o.status)}">${esc(statusText(o))}</span></td>
        <td>${money(o.amount_cents)}</td>`;
      tr.addEventListener('click', () => showDetail(o.id));
      ordersBody.appendChild(tr);
    });
    if (selectedId) await showDetail(selectedId);
  }

  async function showDetail(id) {
    selectedId = id;
    const o = await OrdersService.getOrder(id);
    if (!o) return;

    const tipoFaca = String(o.cartela || '').includes('MIX')
      ? 'MIX'
      : String(o.cartela || '').includes('A3 P')
        ? 'P'
        : 'G';

    detailBox.innerHTML = `
      <h2>Pedido ${esc(o.order_number)}</h2>
      <p class="tag">${esc(tenantName(o.tenant_id || 'lhdigital'))} · ${esc(o.customer_name || 'Sem nome de cliente')} · ${new Date(o.created_at).toLocaleString('pt-BR')}</p>
      <div class="note" style="margin-top:12px">
        <div><strong>WhatsApp:</strong> ${o.customer_whatsapp
          ? `<a href="https://wa.me/${esc(String(o.customer_whatsapp).replace(/\D/g, ''))}" target="_blank" rel="noopener" style="color:#7dd3fc">${esc(Site.formatPhone(o.customer_whatsapp))}</a>` : '—'}</div>
        <div><strong>Parceiro:</strong> ${esc(partnerName(o))}</div>
        <div><strong>Origem:</strong> ${esc(ORIGINS[o.origin] || '—')}</div>
        <div><strong>Cartela:</strong> ${esc(o.cartela)}</div>
        <div><strong>Texto P:</strong> ${esc(o.texto_p)}</div>
        <div><strong>Texto G:</strong> ${esc(o.texto_g)}</div>
        <div><strong>Tema:</strong> ${esc(o.personagem_nome)} (${esc(o.personagem_id || '—')})</div>
        <div><strong>Cor:</strong> <span style="color:${safeColor(o.cor)}">${esc(o.cor)}</span></div>
        <div><strong>Status:</strong> ${esc(statusText(o))}</div>
      </div>
      <form id="valueForm" style="margin-top:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        <label for="orderValue" style="margin:0">Valor combinado (R$)</label>
        <input id="orderValue" type="text" inputmode="decimal" style="width:110px" value="${centsToInput(o.amount_cents)}">
        <button type="submit" class="btn secondary" style="width:auto;padding:8px 14px">Salvar valor</button>
        <span class="tag" id="valueStatus" role="status" style="margin:0"></span>
      </form>
      <div class="btns" style="margin-top:16px;display:flex;flex-wrap:wrap;gap:10px">
        ${o.status === 'aguardando' ? `
        <button type="button" class="btn whats" data-status="aberto">Liberar para produção</button>` : `
        <button type="button" class="btn whats" id="btnGenPdf">Gerar PDF da arte</button>
        <button type="button" class="btn secondary" data-status="produzindo">Marcar produzindo</button>
        <button type="button" class="btn secondary" data-status="entregue">Marcar entregue</button>
        <button type="button" class="btn secondary" data-status="pago">Marcar pago</button>
        <button type="button" class="btn secondary" data-status="aberto">Reabrir</button>`}
        ${o.status !== 'cancelado' ? '<button type="button" class="btn secondary btn-danger" data-status="cancelado">Cancelar pedido</button>' : ''}
      </div>
      <p class="demo-hint" id="pdfStatus"></p>`;

    detailBox.querySelector('#valueForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = detailBox.querySelector('#valueStatus');
      const texto = detailBox.querySelector('#orderValue').value.trim();
      if (!/^\d{1,3}(\.?\d{3})*(,\d{1,2})?$/.test(texto)) { status.textContent = 'Use o formato 34,00'; return; }
      try {
        await OrdersService.updateOrder(o.id, { amount_cents: inputToCents(texto) });
        await refresh();
        await showDetail(o.id);
        detailBox.querySelector('#valueStatus').textContent = 'Valor salvo.';
      } catch (err) {
        console.error(err);
        status.textContent = 'Erro: ' + (err.message || err);
      }
    });
    detailBox.querySelector('#btnGenPdf')?.addEventListener('click', () => generatePdf(o, tipoFaca));
    detailBox.querySelectorAll('[data-status]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const novo = btn.getAttribute('data-status');
        if (novo === 'cancelado' && !confirm(`Cancelar o pedido ${o.order_number}? Ele sai do saldo do parceiro (dá para reabrir depois).`)) return;
        if (o.status === 'aguardando' && novo === 'aberto'
          && !confirm(`Liberar o pedido ${o.order_number} no lugar do parceiro? Ele entra no saldo do parceiro.`)) return;
        await OrdersService.updateOrder(o.id, { status: novo });
        await refresh();
        await showDetail(o.id);
      });
    });
  }

  async function resolvePersonagemUrl(o) {
    if (o.image_path) {
      if (o.image_path.startsWith('data:')) return o.image_path;
      const url = await OrdersService.getUploadUrl(o.image_path);
      if (url) return url;
    }
    if (!o.personagem_id || o.personagem_id === 'nenhum' || o.personagem_id === 'upload') return null;
    return CATALOG.imageUrl(o.personagem_id);
  }

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  async function generatePdf(o, tipoFaca) {
    const btn = document.getElementById('btnGenPdf');
    const setStatus = async (msg) => {
      const el = document.getElementById('pdfStatus');
      if (el) el.textContent = msg;
      // deixa o browser pintar a mensagem antes do trabalho pesado
      await sleep(0);
    };
    try {
      if (btn) btn.disabled = true;
      if (typeof SVG_GEN === 'undefined' || !SVG_GEN.gerarSvgsCartela) {
        throw new Error('Motor SVG não carregou. Dê Ctrl+F5 e tente de novo.');
      }
      if (typeof opentype === 'undefined') {
        throw new Error('opentype.js não carregou. Verifique a internet/CDN e dê Ctrl+F5.');
      }

      await setStatus('1/4 Preparando…');
      const personagemUrl = await resolvePersonagemUrl(o);

      await setStatus('2/4 Montando arte na faca…');
      const { arteSvgText, facaRects } = await SVG_GEN.gerarSvgsCartela({
        tipoCartela: tipoFaca,
        textoP: o.texto_p,
        textoG: o.texto_g,
        corHex: o.cor,
        personagemUrl,
        fixarImagem: true,
        fontUrl: 'assets/fonts/calibri-bold.ttf',
        onProgress: (pct, msg) => {
          const el = document.getElementById('pdfStatus');
          if (el) el.textContent = `${msg} (${pct}%)`;
        }
      });

      const base = `A3_${tipoFaca}_${o.order_number}`;
      await setStatus('3/4 Gerando PDF…');
      await SVG_GEN.downloadSvgAsPdf(
        arteSvgText,
        `${base}_ARTE.pdf`,
        (pct, msg) => {
          const el = document.getElementById('pdfStatus');
          if (el) el.textContent = `${msg} (${pct}%)`;
        },
        { dpi: 300, facaRects }
      );

      await OrdersService.updateOrder(o.id, { status: 'produzindo' });
      await setStatus('4/4 PDF baixado. Status → produzindo.');
      await refresh();
      await showDetail(o.id);
    } catch (err) {
      console.error(err);
      await setStatus('Falhou: ' + (err.message || err));
      alert(`Erro ao gerar PDF: ${err.message || err}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---- Loja: preços, Pix, WhatsApp ---- */
  const settingsForm = document.getElementById('settingsForm');
  const settingsStatus = document.getElementById('settingsStatus');
  const settingsTenant = document.getElementById('settingsTenant');
  const fName = document.getElementById('tenantName');
  const fWhats = document.getElementById('tenantWhats');
  const fPrice = {
    price_mix_cents: document.getElementById('priceMix'),
    price_p_cents: document.getElementById('priceP'),
    price_g_cents: document.getElementById('priceG')
  };
  const fPix = document.getElementById('pixKeyInput');

  function centsToInput(c) {
    return ((c || 0) / 100).toFixed(2).replace('.', ',');
  }
  function inputToCents(str) {
    const n = parseFloat(String(str || '').trim().replace(/\./g, '').replace(',', '.'));
    return isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
  }

  async function setupTenants() {
    tenants = await OrdersService.listTenants();
    // Lojas deste usuário (administrador geral: todas)
    const mine = me.is_super ? tenants : tenants.filter(t => me.tenant_ids.includes(t.id));

    filterTenant.innerHTML = '<option value="">Todas as lojas</option>' +
      mine.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    filterTenant.hidden = !me.can_orders || mine.length < 2;

    settingsTenant.innerHTML = mine
      .map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    const current = mine.find(t => t.id === cfg.TENANT) || mine[0];
    if (current) settingsTenant.value = current.id;
    settingsTenant.disabled = mine.length < 2;
  }

  /* Aparência: logo e cores da faixa */
  const logoFile = document.getElementById('logoFile');
  const stripColors = document.getElementById('stripColors');
  const previewStrip = document.getElementById('brandPreviewStrip');
  const previewLogo = document.getElementById('brandPreviewLogo');
  const appearance = { logoUrl: null, logoFile: null, logoPreview: null, strip: [] };
  const defaultsOf = (id) => (cfg.TENANTS && cfg.TENANTS[id]) || {};

  function renderAppearance() {
    const id = settingsTenant.value;
    const def = defaultsOf(id);
    const logo = appearance.logoPreview || appearance.logoUrl || def.logo || null;
    const name = fName.value || def.name || id;
    previewLogo.innerHTML = logo
      ? `<img src="${esc(/^assets\//.test(logo) ? cfg.path(logo) : logo)}" alt="${esc(name)}">`
      : `<strong>${esc(name)}</strong>`;
    previewStrip.style.background = `linear-gradient(90deg, ${appearance.strip.join(', ')})`;
    stripColors.innerHTML = appearance.strip.map((c, i) => `
      <span class="strip-color">
        <input type="color" value="${esc(c)}" data-i="${i}" aria-label="Cor ${i + 1}">
        ${appearance.strip.length > 2 ? `<button type="button" data-rm="${i}" title="Remover cor">×</button>` : ''}
      </span>`).join('');
    document.getElementById('btnStripAdd').disabled = appearance.strip.length >= 5;
  }

  stripColors.addEventListener('input', (e) => {
    const i = e.target.getAttribute('data-i');
    if (i === null) return;
    appearance.strip[+i] = e.target.value;
    previewStrip.style.background = `linear-gradient(90deg, ${appearance.strip.join(', ')})`;
  });
  stripColors.addEventListener('click', (e) => {
    const i = e.target.getAttribute('data-rm');
    if (i === null) return;
    appearance.strip.splice(+i, 1);
    renderAppearance();
  });
  document.getElementById('btnStripAdd').addEventListener('click', () => {
    if (appearance.strip.length < 5) appearance.strip.push('#ffffff');
    renderAppearance();
  });
  document.getElementById('btnStripDefault').addEventListener('click', () => {
    appearance.strip = [...(defaultsOf(settingsTenant.value).strip || ['#f6e64b', '#37a9e1', '#f05397'])];
    renderAppearance();
  });
  document.getElementById('btnLogoDefault').addEventListener('click', () => {
    appearance.logoUrl = null; appearance.logoFile = null; appearance.logoPreview = null;
    logoFile.value = '';
    renderAppearance();
  });
  logoFile.addEventListener('change', () => {
    const f = logoFile.files[0];
    if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 1024 * 1024) {
      settingsStatus.textContent = 'Logo: use PNG, JPG ou WEBP de até 1 MB.';
      logoFile.value = '';
      return;
    }
    appearance.logoFile = f;
    if (appearance.logoPreview) URL.revokeObjectURL(appearance.logoPreview);
    appearance.logoPreview = URL.createObjectURL(f);
    settingsStatus.textContent = 'Logo novo: clique em Salvar para publicar.';
    renderAppearance();
  });
  fName.addEventListener('input', renderAppearance);

  async function loadSettings() {
    const id = settingsTenant.value;
    if (!id) return;
    const t = await OrdersService.getTenant(id, { fresh: true });
    fName.value = t.name || '';
    fWhats.value = t.whatsapp_number || '';
    Object.entries(fPrice).forEach(([k, input]) => { input.value = centsToInput(t[k]); });
    fPix.value = t.pix_key || '';
    appearance.logoUrl = t.logo_url || null;
    appearance.logoFile = null;
    if (appearance.logoPreview) URL.revokeObjectURL(appearance.logoPreview);
    appearance.logoPreview = null;
    logoFile.value = '';
    const savedStrip = t.theme && Array.isArray(t.theme.strip) ? t.theme.strip : null;
    appearance.strip = [...(savedStrip || defaultsOf(id).strip || ['#f6e64b', '#37a9e1', '#f05397'])];
    renderAppearance();
    settingsStatus.textContent = '';
    const semPreco = !t.price_mix_cents && !t.price_p_cents && !t.price_g_cents;
    if (semPreco) document.getElementById('settingsCard').open = true;
  }

  // Mostra só o que o usuário pode usar (quem barra de verdade é o banco)
  function applyPermissions() {
    document.getElementById('tenantBar').hidden = !me.can_settings && !me.can_partners;
    document.getElementById('settingsCard').hidden = !me.can_settings;
    document.getElementById('partnersCard').hidden = !me.can_partners;
    document.getElementById('usersCard').hidden = !me.is_super;
    filterStatus.hidden = !me.can_orders;
    document.getElementById('ordersTableBox').hidden = !me.can_orders;
    detailBox.hidden = !me.can_orders;
  }

  function loadStoreCards() {
    return Promise.all([
      me.can_settings ? loadSettings() : null,
      me.can_partners ? loadPartners() : null
    ]);
  }

  settingsTenant.addEventListener('change', () => { resetPartnerForm(); loadStoreCards(); });

  // Senha aleatória, sem caracteres que se confundem (0/O, 1/l/I)
  function generatePassword() {
    const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let out = '';
    while (out.length < 12) {
      const [n] = crypto.getRandomValues(new Uint8Array(1));
      if (n < 256 - (256 % abc.length)) out += abc[n % abc.length];
    }
    return out;
  }
  document.querySelectorAll('[data-gen]').forEach(btn => btn.addEventListener('click', () => {
    document.getElementById(btn.getAttribute('data-gen')).value = generatePassword();
  }));

  function fillTenantOptions() {
    const keep = settingsTenant.value;
    [...settingsTenant.options].forEach(o => { o.textContent = tenantName(o.value); });
    [...filterTenant.options].forEach(o => { if (o.value) o.textContent = tenantName(o.value); });
    settingsTenant.value = keep;
  }

  /* ---- Parceiros da loja ---- */
  const partnersBody = document.getElementById('partnersBody');
  const partnerForm = document.getElementById('partnerForm');
  const partnerStatus = document.getElementById('partnerStatus');
  const pf = {
    id: document.getElementById('partnerId'),
    name: document.getElementById('partnerName'),
    email: document.getElementById('partnerEmail'),
    whatsapp: document.getElementById('partnerWhats'),
    active: document.getElementById('partnerActive'),
    price_mix_cents: document.getElementById('partnerMix'),
    price_p_cents: document.getElementById('partnerP'),
    price_g_cents: document.getElementById('partnerG')
  };
  const partnerPass = document.getElementById('partnerPass');
  const btnPartnerSave = document.getElementById('btnPartnerSave');
  let partners = [];

  const priceCell = (c) => (c === null || c === undefined ? '<span class="tag">loja</span>' : money(c));
  const optCents = (str) => (String(str || '').trim() === '' ? null : inputToCents(str));

  const linkEl = document.getElementById('partnerLink');
  function showPartnerLink(p) {
    const ok = Boolean(p && p.code);
    document.getElementById('partnerLinkBox').hidden = !ok;
    linkEl.href = linkEl.textContent = ok ? Site.partnerLink(p) : '';
  }
  document.getElementById('btnCopyLink').addEventListener('click', async () => {
    const copiou = await navigator.clipboard.writeText(linkEl.href).then(() => true, () => false);
    partnerStatus.textContent = copiou ? 'Link copiado.' : 'Não deu para copiar. Selecione o link e copie.';
  });

  function resetPartnerForm() {
    pf.id.value = '';
    pf.name.value = '';
    pf.email.value = '';
    pf.whatsapp.value = '';
    showPartnerLink(null);
    partnerPass.value = '';
    pf.active.value = '1';
    ['price_mix_cents', 'price_p_cents', 'price_g_cents'].forEach(k => { pf[k].value = ''; });
    btnPartnerSave.textContent = 'Adicionar parceiro';
  }

  function editPartner(p) {
    pf.id.value = p.id;
    pf.name.value = p.name || '';
    pf.email.value = p.email || '';
    pf.whatsapp.value = p.whatsapp ? Site.formatPhone(p.whatsapp) : '';
    showPartnerLink(p);
    partnerPass.value = '';
    pf.active.value = p.active === false ? '0' : '1';
    ['price_mix_cents', 'price_p_cents', 'price_g_cents'].forEach(k => {
      pf[k].value = p[k] === null || p[k] === undefined ? '' : centsToInput(p[k]);
    });
    btnPartnerSave.textContent = 'Salvar alterações';
    partnerStatus.textContent = '';
    pf.name.focus();
  }

  async function loadPartners() {
    const tenantId = settingsTenant.value;
    document.getElementById('partnersTenantName').textContent = tenantId ? `(${tenantName(tenantId)})` : '';
    if (!tenantId) return;
    partners = await OrdersService.listPartners({ tenantId });
    partnersBody.innerHTML = partners.length ? '' : '<tr><td colspan="7">Nenhum parceiro nesta loja.</td></tr>';
    partners.forEach(p => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      tr.innerHTML = `
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.email || '—')}</td>
        <td>${p.user_id ? 'Ligado' : '<span class="tag">Sem login</span>'}</td>
        <td>${priceCell(p.price_mix_cents)}</td>
        <td>${priceCell(p.price_p_cents)}</td>
        <td>${priceCell(p.price_g_cents)}</td>
        <td><span class="pill-status ${p.active === false ? 'cancelado' : 'pago'}">${p.active === false ? 'inativo' : 'ativo'}</span></td>`;
      tr.addEventListener('click', () => editPartner(p));
      partnersBody.appendChild(tr);
    });
  }

  async function loadPartnerNames() {
    partnerNames = new Map((await OrdersService.listPartners()).map(p => [p.id, p.name]));
  }

  document.getElementById('btnPartnerNew').addEventListener('click', () => { resetPartnerForm(); partnerStatus.textContent = ''; });

  partnerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    partnerStatus.textContent = 'Salvando…';
    try {
      const senha = partnerPass.value.trim();
      if (senha && !pf.email.value.trim()) throw new Error('Informe o e-mail para criar o acesso');
      if (senha && senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
      const salvo = await OrdersService.savePartner({
        id: pf.id.value || null,
        tenant_id: settingsTenant.value,
        name: pf.name.value,
        email: pf.email.value,
        whatsapp: pf.whatsapp.value,
        active: pf.active.value === '1',
        price_mix_cents: optCents(pf.price_mix_cents.value),
        price_p_cents: optCents(pf.price_p_cents.value),
        price_g_cents: optCents(pf.price_g_cents.value)
      });
      pf.id.value = salvo.id; // se a senha falhar, salvar de novo não duplica o parceiro
      btnPartnerSave.textContent = 'Salvar alterações';
      let msg = 'Salvo.';
      if (senha) {
        const r = await OrdersService.setPartnerPassword(salvo.id, senha);
        msg = r && r.existed
          ? 'Salvo, mas este e-mail já tem um login. A senha não foi trocada.'
          : `Salvo. Acesso: ${pf.email.value.trim()} / ${senha}`;
      }
      resetPartnerForm();
      await Promise.all([loadPartners(), loadPartnerNames()]);
      showPartnerLink(salvo);
      partnerStatus.textContent = msg;
    } catch (err) {
      console.error(err);
      partnerStatus.textContent = 'Erro: ' + (err.message || err);
    }
  });

  /* ---- Usuários e permissões (só administrador geral) ---- */
  const $ = (id) => document.getElementById(id);
  const userForm = $('userForm');
  const userStatus = $('userStatus');
  const PERMS = [['can_orders', 'canOrders', 'pedidos'], ['can_settings', 'canSettings', 'configurações'], ['can_partners', 'canPartners', 'parceiros']];

  function fillUserForm(u) {
    const isNew = !u;
    const row = u || { can_orders: true, can_settings: true, can_partners: true, tenant_ids: [] };
    const self = !isNew && row.user_id === me.user_id;
    $('userId').value = row.user_id || '';
    $('userName').value = row.name || '';
    $('userEmail').value = row.email || '';
    $('userEmail').readOnly = !isNew;
    $('userPass').value = '';
    $('userPass').required = isNew;
    $('userPassLabel').textContent = isNew ? 'Senha (mínimo 8 caracteres)' : 'Nova senha (vazio = não muda)';
    $('userType').value = row.is_super ? 'super' : 'loja';
    $('userActive').value = row.active === false ? '0' : '1';
    // Ninguém tira o próprio acesso
    $('userType').disabled = self;
    $('userActive').disabled = self;
    $('userTenants').innerHTML = tenants.map(t => `
      <label><input type="checkbox" value="${esc(t.id)}" ${(row.tenant_ids || []).includes(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('');
    PERMS.forEach(([k, id]) => { $(id).checked = Boolean(row[k]); });
    $('btnUserSave').textContent = isNew ? 'Adicionar usuário' : 'Salvar alterações';
    syncUserType();
  }

  function syncUserType() {
    const isSuper = $('userType').value === 'super';
    $('userScope').hidden = isSuper;
    $('userSuperNote').hidden = !isSuper;
  }
  $('userType').addEventListener('change', syncUserType);

  async function loadUsers() {
    const users = await OrdersService.listUsers();
    const body = $('usersBody');
    body.innerHTML = users.length ? '' : '<tr><td colspan="5">Nenhum usuário.</td></tr>';
    users.forEach(u => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      const pode = PERMS.filter(([k]) => u[k]).map(p => p[2]).join(', ');
      tr.innerHTML = `
        <td><strong>${esc(u.name || '—')}</strong></td>
        <td>${esc(u.email || '—')}</td>
        <td>${u.is_super ? 'Todas' : esc((u.tenant_ids || []).map(tenantName).join(', ') || '—')}</td>
        <td>${u.is_super ? 'Administrador geral' : esc(pode || '—')}</td>
        <td><span class="pill-status ${u.active === false ? 'cancelado' : 'pago'}">${u.active === false ? 'inativo' : 'ativo'}</span></td>`;
      tr.addEventListener('click', () => { fillUserForm(u); userStatus.textContent = ''; $('userName').focus(); });
      body.appendChild(tr);
    });
  }

  $('btnUserNew').addEventListener('click', () => { fillUserForm(null); userStatus.textContent = ''; });

  userForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    userStatus.textContent = 'Salvando…';
    $('btnUserSave').disabled = true;
    try {
      const email = $('userEmail').value.trim();
      const password = $('userPass').value.trim();
      const isSuper = $('userType').value === 'super';
      const r = await OrdersService.saveUser({
        user_id: $('userId').value || null,
        name: $('userName').value.trim(),
        email, password,
        active: $('userActive').value === '1',
        is_super: isSuper,
        tenant_ids: [...$('userTenants').querySelectorAll('input:checked')].map(i => i.value),
        can_orders: $('canOrders').checked,
        can_settings: $('canSettings').checked,
        can_partners: $('canPartners').checked
      });
      fillUserForm(null);
      await loadUsers();
      userStatus.textContent = r.existed
        ? 'Permissões salvas. Este e-mail já tinha login; a senha continua a antiga (para trocar, clique no usuário).'
        : password ? `Salvo. Acesso: ${email} / ${password}` : 'Salvo.';
    } catch (err) {
      console.error(err);
      userStatus.textContent = 'Erro: ' + (err.message || err);
    } finally {
      $('btnUserSave').disabled = false;
    }
  });

  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    settingsStatus.textContent = 'Salvando…';
    try {
      const id = settingsTenant.value;
      if (appearance.logoFile) {
        settingsStatus.textContent = 'Enviando logo…';
        appearance.logoUrl = await OrdersService.uploadTenantLogo(id, appearance.logoFile);
      }
      const def = defaultsOf(id);
      const sameAsDefault = def.strip && def.strip.join() === appearance.strip.join();
      const patch = {
        name: fName.value, whatsapp_number: fWhats.value, pix_key: fPix.value,
        logo_url: appearance.logoUrl,
        theme: sameAsDefault ? null : { strip: appearance.strip }
      };
      Object.entries(fPrice).forEach(([k, input]) => { patch[k] = inputToCents(input.value); });
      const saved = await OrdersService.updateTenant(id, patch);
      if (id === cfg.TENANT && window.Site && Site.applyBrand) Site.applyBrand(saved);
      tenants = await OrdersService.listTenants();
      fillTenantOptions();
      await loadSettings();
      settingsStatus.textContent = 'Salvo.';
    } catch (err) {
      console.error(err);
      settingsStatus.textContent = 'Erro ao salvar: ' + (err.message || err);
    }
  });

  const u = await requireAdmin();
  if (u) {
    applyPermissions();
    await setupTenants().then(loadStoreCards).catch(err => {
      console.error(err);
      settingsStatus.textContent = 'Não foi possível carregar as configurações (rodou o schema.sql atualizado?).';
    });
    if (me.is_super) {
      fillUserForm(null);
      loadUsers().catch(err => { console.error(err); userStatus.textContent = 'Erro: ' + (err.message || err); });
    }
    if (me.can_orders) {
      await loadPartnerNames().catch(console.error);
      await refresh();
    }
  }
});
