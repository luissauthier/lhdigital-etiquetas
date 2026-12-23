/* Pedidos: Supabase quando configurado; senão localStorage (demo Pages). */
window.OrdersService = (() => {
  const LS_ORDERS = 'lhdigital_orders_v1';
  const LS_PARTNERS = 'lhdigital_partners_v1';
  const LS_SESSION = 'lhdigital_session_v1';
  const LS_USERS = 'lhdigital_users_v1';

  function cfg() { return window.APP_CONFIG; }

  function client() {
    if (!cfg().supabaseConfigured()) return null;
    if (!window.__sb && window.supabase) {
      window.__sb = window.supabase.createClient(cfg().SUPABASE_URL, cfg().SUPABASE_ANON_KEY);
    }
    return window.__sb || null;
  }

  function genOrderNumber() {
    const d = new Date();
    const y = d.getFullYear().toString().slice(-2);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const r = Math.floor(Math.random() * 9000) + 1000;
    return `LH${y}${m}${day}-${r}`;
  }

  function readLS(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeLS(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  /* ---- Lojas (tenants): marca, WhatsApp, Pix e preço por cartela ---- */

  const LS_TENANTS = 'lhdigital_tenants_v1';
  const TENANT_FIELDS = ['name', 'logo_url', 'theme', 'whatsapp_number', 'pix_key',
    'price_mix_cents', 'price_p_cents', 'price_g_cents'];
  const tenantCache = new Map();

  function demoTenants() {
    let list = readLS(LS_TENANTS, null);
    if (!list) {
      list = Object.entries(cfg().TENANTS).map(([id, t]) => ({
        id, name: t.name, active: true, logo_url: null, theme: {},
        whatsapp_number: t.whatsapp || '', pix_key: '',
        price_mix_cents: 0, price_p_cents: 0, price_g_cents: 0
      }));
      writeLS(LS_TENANTS, list);
    }
    return list;
  }

  function withDefaults(id, row) {
    const t = cfg().TENANTS[id] || {};
    return {
      id,
      name: t.name || id,
      logo_url: null,
      theme: {},
      whatsapp_number: t.whatsapp || '',
      pix_key: '',
      price_mix_cents: 0,
      price_p_cents: 0,
      price_g_cents: 0,
      ...(row || {})
    };
  }

  // Loja atual do site (ou outra, por id)
  async function getTenant(id = cfg().TENANT, { fresh = false } = {}) {
    if (tenantCache.has(id) && !fresh) return tenantCache.get(id);
    const sb = client();
    let row = null;
    if (sb) {
      const { data, error } = await sb.from('tenants').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      row = data;
    } else {
      row = demoTenants().find(t => t.id === id) || null;
    }
    const t = withDefaults(id, row);
    tenantCache.set(id, t);
    return t;
  }

  async function listTenants() {
    const sb = client();
    if (sb) {
      const { data, error } = await sb.from('tenants').select('*').order('name');
      if (error) throw error;
      return (data || []).map(r => withDefaults(r.id, r));
    }
    return demoTenants().map(r => withDefaults(r.id, r));
  }

  const isHexColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

  // Logo da loja: bucket público brand-assets/<loja>/logo-<uuid>.<ext> (até 1 MB).
  // Demo: vira data URL (fica no localStorage).
  async function uploadTenantLogo(tenantId, file) {
    if (!file) return null;
    const ext = UPLOAD_EXT[file.type];
    if (!ext) throw new Error('Formato não suportado (use PNG, JPG ou WEBP).');
    if (file.size > 1024 * 1024) throw new Error('Logo muito grande (máximo 1 MB).');
    const sb = client();
    if (!sb) {
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('Falha ao ler a imagem.'));
        fr.readAsDataURL(file);
      });
    }
    const path = `${tenantId}/logo-${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from('brand-assets').upload(path, file, {
      cacheControl: '31536000', contentType: file.type, upsert: false
    });
    if (error) throw error;
    return sb.storage.from('brand-assets').getPublicUrl(path).data.publicUrl;
  }

  async function updateTenant(id, patch) {
    const clean = {};
    ['price_mix_cents', 'price_p_cents', 'price_g_cents'].forEach(k => {
      if (k in patch) clean[k] = Math.max(0, Math.round(Number(patch[k]) || 0));
    });
    ['name', 'pix_key'].forEach(k => {
      if (k in patch) clean[k] = String(patch[k] || '').trim();
    });
    if ('logo_url' in patch) {
      const url = String(patch.logo_url || '').trim();
      if (url && !/^(https:\/\/|assets\/|data:image\/(png|jpeg|webp);)/.test(url)) throw new Error('Endereço do logo inválido.');
      clean.logo_url = url || null;
    }
    if ('theme' in patch) {
      const strip = patch.theme && patch.theme.strip;
      if (strip == null) clean.theme = {};
      else {
        if (!Array.isArray(strip) || strip.length < 2 || strip.length > 5 || !strip.every(isHexColor)) {
          throw new Error('Cores da faixa inválidas.');
        }
        clean.theme = { strip: strip.map(c => c.toLowerCase()) };
      }
    }
    if ('whatsapp_number' in patch) clean.whatsapp_number = String(patch.whatsapp_number || '').replace(/\D/g, '');
    if ('name' in clean && !clean.name) delete clean.name;

    const sb = client();
    let row;
    if (sb) {
      const { data, error } = await sb.from('tenants').update(clean).eq('id', id).select().single();
      if (error) throw error;
      row = data;
    } else {
      const list = demoTenants();
      const i = list.findIndex(t => t.id === id);
      if (i < 0) throw new Error('Loja não encontrada');
      list[i] = { ...list[i], ...clean };
      writeLS(LS_TENANTS, list);
      row = list[i];
    }
    const t = withDefaults(id, row);
    tenantCache.set(id, t);
    return t;
  }

  // Marca da loja para o site público (sem preço nem Pix)
  async function getStore(id = cfg().TENANT) {
    const sb = client();
    if (!sb) return getTenant(id);
    const { data, error } = await sb.rpc('store_info', { p_id: id });
    if (error) throw error;
    return data;
  }

  // Parceiro do link ?parceiro=<codigo>: nome, WhatsApp e loja (null se não existir)
  async function getPartnerInfo(code) {
    if (!code) return null;
    const sb = client();
    if (sb) {
      const { data, error } = await sb.rpc('partner_info', { p_code: code });
      if (error) throw error;
      return data || null;
    }
    const p = ensureDemoPartners().find(x => x.code === code && x.active);
    return p ? { code: p.code, name: p.name, whatsapp: p.whatsapp || '', tenant_id: p.tenant_id } : null;
  }

  // WhatsApp brasileiro → 55 + DDD + número; '' se inválido
  function normalizePhone(v) {
    let d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return /^55[1-9]\d{9,10}$/.test(d) ? d : '';
  }

  /* ---- Pedidos ---- */

  // Supabase: pedido entra pela função create_order (preço, nº, status e parceiro definidos no servidor).
  async function createOrder(payload) {
    const sb = client();
    if (sb) {
      const { data, error } = await sb.rpc('create_order', {
        p_tenant: cfg().TENANT,
        p_customer_name: payload.customer_name || null,
        p_texto_p: payload.texto_p || '',
        p_texto_g: payload.texto_g || '',
        p_cartela: payload.cartela || '',
        p_cor: payload.cor || '',
        p_personagem_id: payload.personagem_id || null,
        p_personagem_nome: payload.personagem_nome || '',
        p_image_path: payload.image_path || null,
        p_customer_whatsapp: payload.customer_whatsapp || null,
        p_partner_code: cfg().PARTNER_CODE
      });
      if (error) throw error;
      return { ...payload, ...data };
    }

    // Demo (localStorage)
    const user = demoSession();
    const byLink = ensureDemoPartners().find(p => p.code === cfg().PARTNER_CODE && p.active) || null;
    const partner = user?.role === 'partner'
      ? ensureDemoPartners().find(p => p.id === user.partner_id) : byLink;
    const tenantId = partner?.tenant_id || cfg().TENANT;
    const tenant = await getTenant(tenantId, { fresh: true });
    const order = {
      id: crypto.randomUUID(),
      order_number: genOrderNumber(),
      status: user?.role !== 'partner' && partner ? 'aguardando' : 'aberto',
      customer_name: payload.customer_name || null,
      customer_whatsapp: payload.customer_whatsapp || null,
      origin: user?.role === 'partner' ? 'parceiro' : partner ? 'link' : 'site',
      texto_p: payload.texto_p || '',
      texto_g: payload.texto_g || '',
      cartela: payload.cartela || '',
      cor: payload.cor || '',
      personagem_id: payload.personagem_id || null,
      personagem_nome: payload.personagem_nome || '',
      image_path: payload.image_path || null,
      amount_cents: effectivePrice(tenant, partner, payload.cartela),
      partner_id: partner ? partner.id : null,
      tenant_id: tenantId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const list = readLS(LS_ORDERS, []);
    list.unshift(order);
    writeLS(LS_ORDERS, list);
    return order;
  }

  async function listOrders({ partnerId = null, status = null, tenantId = null } = {}) {
    const sb = client();
    if (sb) {
      let q = sb.from('orders').select('*').order('created_at', { ascending: false });
      if (partnerId) q = q.eq('partner_id', partnerId);
      if (status) q = q.eq('status', status);
      if (tenantId) q = q.eq('tenant_id', tenantId);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    }

    let list = readLS(LS_ORDERS, []);
    if (partnerId) list = list.filter(o => o.partner_id === partnerId);
    if (status) list = list.filter(o => o.status === status);
    if (tenantId) list = list.filter(o => (o.tenant_id || 'lhdigital') === tenantId);
    return list;
  }

  async function getOrder(id) {
    const sb = client();
    if (sb) {
      const { data, error } = await sb.from('orders').select('*').eq('id', id).single();
      if (error) throw error;
      return data;
    }
    return readLS(LS_ORDERS, []).find(o => o.id === id) || null;
  }

  async function updateOrder(id, patch) {
    const updated = { ...patch, updated_at: new Date().toISOString() };
    const sb = client();
    if (sb) {
      const { data, error } = await sb.from('orders').update(updated).eq('id', id).select().single();
      if (error) throw error;
      return data;
    }
    const list = readLS(LS_ORDERS, []);
    const i = list.findIndex(o => o.id === id);
    if (i < 0) throw new Error('Pedido não encontrado');
    list[i] = { ...list[i], ...updated };
    writeLS(LS_ORDERS, list);
    return list[i];
  }

  // Parceiro logado: libera (true) ou cancela (false) um pedido que veio pelo link dele
  async function decideOrder(id, approve) {
    const sb = client();
    if (sb) {
      const { error } = await sb.rpc('partner_decide_order', { p_id: id, p_approve: approve });
      if (error) throw error;
      return;
    }
    const user = await currentUser();
    const o = await getOrder(id);
    if (!o || user?.role !== 'partner' || o.partner_id !== user.partner_id || o.status !== 'aguardando') {
      throw new Error('Este pedido não está mais aguardando você');
    }
    await updateOrder(id, { status: approve ? 'aberto' : 'cancelado' });
  }

  const UPLOAD_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

  // Retorna o path salvo no pedido. Demo: data URL (fica no localStorage).
  async function uploadOrderImage(file) {
    if (!file) return null;
    const sb = client();
    if (!sb) {
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('Falha ao ler a imagem.'));
        fr.readAsDataURL(file);
      });
    }
    const ext = UPLOAD_EXT[file.type];
    if (!ext) throw new Error('Formato de imagem não suportado (use PNG, JPG ou WEBP).');
    const path = `uploads/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from('order-uploads').upload(path, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false
    });
    if (error) throw error;
    return path;
  }

  // Bucket privado: só admin consegue gerar a URL (assinada, 10 min).
  async function getUploadUrl(path) {
    if (!path) return null;
    if (path.startsWith('data:')) return path;
    const sb = client();
    if (!sb) return null;
    const { data, error } = await sb.storage.from('order-uploads').createSignedUrl(path, 600);
    if (error) throw error;
    return data?.signedUrl || null;
  }

  /* ---- Auth / roles (admin & parceiro) ---- */

  function demoSession() {
    return readLS(LS_SESSION, null);
  }

  function setDemoSession(session) {
    if (!session) localStorage.removeItem(LS_SESSION);
    else writeLS(LS_SESSION, session);
  }

  async function signIn(email, password) {
    const sb = client();
    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return data.session;
    }
    // Demo: admin@lhdigital.local / admin123 | parceiro@lhdigital.local / parceiro123
    const partners = ensureDemoPartners();
    if (email === 'admin@lhdigital.local' && password === 'admin123') {
      const s = adminSession({ email, is_super: true });
      setDemoSession(s);
      return s;
    }
    const du = readLS(LS_USERS, []).find(x => x.email === email && x.password === password && x.active);
    if (du) {
      const s = adminSession(du);
      setDemoSession(s);
      return s;
    }
    const p = partners.find(x => x.email === email && x.password === password && x.active);
    if (p) {
      const s = { role: 'partner', email, partner_id: p.id, partner_name: p.name, tenant_id: p.tenant_id };
      setDemoSession(s);
      return s;
    }
    throw new Error('E-mail ou senha inválidos (modo demo).');
  }

  async function signOut() {
    const sb = client();
    if (sb) await sb.auth.signOut();
    setDemoSession(null);
  }

  // Linha de admins → sessão do painel (aceita também o modelo antigo, só com tenant_id)
  function adminSession(a) {
    const is_super = a.is_super === undefined ? !a.tenant_id : Boolean(a.is_super);
    const tenant_ids = is_super ? [] : (a.tenant_ids || [a.tenant_id].filter(Boolean));
    return {
      role: 'admin', email: a.email || '', user_id: a.user_id, partner_id: null,
      is_super, tenant_ids, tenant_id: is_super ? null : (tenant_ids[0] || null),
      can_orders: is_super || a.can_orders !== false,
      can_settings: is_super || a.can_settings !== false,
      can_partners: is_super || a.can_partners !== false
    };
  }

  async function currentUser() {
    const sb = client();
    if (sb) {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      const { data: admin } = await sb.from('admins').select('*').eq('user_id', session.user.id).maybeSingle();
      if (admin && admin.active !== false) return adminSession({ ...admin, email: session.user.email });
      const { data: partner } = await sb.from('partners').select('*').eq('user_id', session.user.id).maybeSingle();
      if (partner) {
        return {
          role: 'partner', email: session.user.email, user_id: session.user.id,
          partner_id: partner.id, partner_name: partner.name, tenant_id: partner.tenant_id
        };
      }
      return { role: 'user', email: session.user.email, user_id: session.user.id };
    }
    return demoSession();
  }

  function ensureDemoPartners() {
    let list = readLS(LS_PARTNERS, null);
    if (!list) {
      list = [{
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Papelaria Demo',
        code: 'papelaria-demo',
        whatsapp: '',
        email: 'parceiro@lhdigital.local',
        password: 'parceiro123',
        tenant_id: 'lhdigital',
        active: true
      }];
      writeLS(LS_PARTNERS, list);
    }
    return list;
  }

  async function listPartners({ tenantId = null } = {}) {
    const sb = client();
    if (sb) {
      let q = sb.from('partners').select('*').order('name');
      if (tenantId) q = q.eq('tenant_id', tenantId);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    }
    let list = ensureDemoPartners().map(({ password, ...rest }) => rest);
    if (tenantId) list = list.filter(p => p.tenant_id === tenantId);
    return list.sort((x, y) => x.name.localeCompare(y.name));
  }

  // Admin: cria (id vazio) ou edita parceiro. Preço null = usa o preço da loja.
  async function savePartner(p) {
    const whatsapp = normalizePhone(p.whatsapp);
    if (p.whatsapp && !whatsapp) throw new Error('WhatsApp do parceiro inválido (use DDD + número)');
    const priceOrNull = (v) => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.round(Number(v) || 0)));
    const args = {
      p_id: p.id || null,
      p_tenant: p.tenant_id,
      p_name: String(p.name || '').trim(),
      p_email: String(p.email || '').trim().toLowerCase() || null,
      p_active: p.active !== false,
      p_price_mix_cents: priceOrNull(p.price_mix_cents),
      p_price_p_cents: priceOrNull(p.price_p_cents),
      p_price_g_cents: priceOrNull(p.price_g_cents),
      p_whatsapp: whatsapp
    };
    const sb = client();
    if (sb) {
      const { data, error } = await sb.rpc('admin_save_partner', args);
      if (error) throw error;
      return data;
    }
    if (!args.p_name) throw new Error('Informe o nome do parceiro');
    const list = ensureDemoPartners();
    const row = {
      tenant_id: args.p_tenant, name: args.p_name, email: args.p_email, active: args.p_active, whatsapp,
      price_mix_cents: args.p_price_mix_cents, price_p_cents: args.p_price_p_cents, price_g_cents: args.p_price_g_cents
    };
    if (args.p_id) {
      const i = list.findIndex(x => x.id === args.p_id);
      if (i < 0) throw new Error('Parceiro não encontrado');
      list[i] = { ...list[i], ...row };
    } else {
      const base = args.p_name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'parceiro';
      let code = base;
      for (let n = 2; list.some(x => x.code === code); n++) code = `${base}-${n}`;
      list.push({ id: crypto.randomUUID(), password: 'parceiro123', code, ...row });
    }
    writeLS(LS_PARTNERS, list);
    return args.p_id ? { id: args.p_id, ...row } : list[list.length - 1];
  }

  // Parceiro logado (para preço próprio no simulador)
  async function myPartner() {
    const user = await currentUser().catch(() => null);
    if (!user || user.role !== 'partner') return null;
    const sb = client();
    if (sb) {
      const { data } = await sb.from('partners').select('*').eq('id', user.partner_id).maybeSingle();
      return data || null;
    }
    return ensureDemoPartners().find(p => p.id === user.partner_id) || null;
  }

  // Preço efetivo: preço do parceiro (se definido) senão o da loja
  function effectivePrice(tenant, partner, cartela) {
    const key = cartela === 'A3 MIX' ? 'price_mix_cents' : cartela === 'A3 P' ? 'price_p_cents' : cartela === 'A3 G' ? 'price_g_cents' : null;
    if (!key) return 0;
    const own = partner ? partner[key] : null;
    return (own !== null && own !== undefined) ? own : (tenant?.[key] || 0);
  }

  /* ---- Usuários do painel (só administrador geral) ---- */

  // Edge Function "usuarios": cria login / troca senha no servidor
  async function callLogin(body) {
    const { data, error } = await client().functions.invoke('usuarios', { body });
    if (!error) return data;
    const res = error.context;
    let msg = '';
    if (res && typeof res.json === 'function') msg = (await res.json().catch(() => ({}))).error || '';
    if (!msg && (!res || !res.status || res.status === 404)) {
      msg = 'a função "usuarios" ainda não está publicada no Supabase.';
    }
    throw new Error(msg || error.message);
  }

  async function listUsers() {
    const sb = client();
    if (sb) {
      const { data, error } = await sb.from('admins').select('*').order('created_at');
      if (error) throw error;
      return data || [];
    }
    return readLS(LS_USERS, []).map(({ password, ...rest }) => rest);
  }

  // user_id vazio = usuário novo (senha obrigatória). Retorna { existed } se o login já existia.
  async function saveUser(u) {
    const email = String(u.email || '').trim().toLowerCase();
    const password = String(u.password || '');
    if (!u.user_id && !password) throw new Error('Defina uma senha para o usuário novo');
    if (password && password.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
    if (!u.is_super) {
      if (!(u.tenant_ids || []).length) throw new Error('Escolha pelo menos uma loja');
      if (!u.can_orders && !u.can_settings && !u.can_partners) throw new Error('Escolha pelo menos uma permissão');
    }
    const sb = client();
    if (sb) {
      const save = async () => {
        const { error } = await sb.rpc('admin_save_user', {
          p_user_id: u.user_id || null, p_email: email, p_name: u.name || '', p_active: u.active !== false,
          p_is_super: Boolean(u.is_super), p_tenant_ids: u.tenant_ids || [],
          p_can_orders: Boolean(u.can_orders), p_can_settings: Boolean(u.can_settings),
          p_can_partners: Boolean(u.can_partners)
        });
        if (error) throw error;
      };
      if (u.user_id) {
        await save();
        if (password) await callLogin({ target: 'admin', user_id: u.user_id, password });
        return { existed: false };
      }
      const r = await callLogin({ target: 'admin', email, password });
      await save();
      return { existed: Boolean(r && r.existed) };
    }
    const list = readLS(LS_USERS, []);
    const row = {
      email, name: u.name || '', active: u.active !== false, is_super: Boolean(u.is_super),
      tenant_ids: u.is_super ? [] : u.tenant_ids, can_orders: Boolean(u.is_super || u.can_orders),
      can_settings: Boolean(u.is_super || u.can_settings), can_partners: Boolean(u.is_super || u.can_partners)
    };
    const i = list.findIndex(x => (u.user_id ? x.user_id === u.user_id : x.email === email));
    if (i >= 0) list[i] = { ...list[i], ...row, ...(password ? { password } : {}) };
    else list.push({ user_id: crypto.randomUUID(), password, ...row });
    writeLS(LS_USERS, list);
    return { existed: false };
  }

  // Cria o login do parceiro (ou troca a senha, se já tiver)
  async function setPartnerPassword(partnerId, password) {
    if (String(password || '').length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
    if (client()) return callLogin({ target: 'partner', partner_id: partnerId, password });
    const list = ensureDemoPartners();
    const p = list.find(x => x.id === partnerId);
    if (!p) throw new Error('Parceiro não encontrado');
    p.password = password;
    p.user_id = p.user_id || crypto.randomUUID();
    writeLS(LS_PARTNERS, list);
    return { updated: true };
  }

  async function partnerBalanceCents(partnerId) {
    const orders = await listOrders({ partnerId });
    return orders
      .filter(o => !['aguardando', 'cancelado', 'pago'].includes(o.status))
      .reduce((sum, o) => sum + (o.amount_cents || 0), 0);
  }

  return {
    createOrder,
    decideOrder,
    listOrders,
    getOrder,
    updateOrder,
    uploadOrderImage,
    uploadTenantLogo,
    getUploadUrl,
    getTenant,
    getStore,
    getPartnerInfo,
    normalizePhone,
    listTenants,
    updateTenant,
    signIn,
    signOut,
    currentUser,
    listPartners,
    savePartner,
    setPartnerPassword,
    listUsers,
    saveUser,
    myPartner,
    effectivePrice,
    partnerBalanceCents,
    genOrderNumber,
    ensureDemoPartners,
    usingSupabase: () => Boolean(client())
  };
})();
