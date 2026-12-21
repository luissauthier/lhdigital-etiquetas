/* Navegação, cabeçalho padrão e menu de perfil */
window.Site = (() => {
  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function passParams() {
    const qs = new URLSearchParams(location.search);
    const out = new URLSearchParams();
    ['papelaria', 'hidewhats', 'zap'].forEach(k => {
      if (qs.has(k)) out.set(k, qs.get(k) || '');
    });
    return out;
  }

  function withParams(url) {
    const p = passParams();
    if (!p.toString()) return url;
    return url + (url.includes('?') ? '&' : '?') + p.toString();
  }

  function navUrl(key) {
    const cfg = window.APP_CONFIG;
    if (!cfg) return '#';
    const map = {
      home: cfg.path(''),
      etiquetas: cfg.path('etiquetas.html'),
      catalogo: cfg.path('catalogo.html'),
      login: cfg.path('login.html'),
      admin: cfg.path('admin.html'),
      parceiro: cfg.path('parceiro.html'),
      whats: `https://wa.me/${cfg.WHATSAPP_NUMBER}`
    };
    return withParams(map[key] || '#');
  }

  function pageKey() {
    return document.body.getAttribute('data-page') || '';
  }

  function renderHeaderShell() {
    const header = document.getElementById('siteHeader');
    if (!header) return;

    const active = pageKey();
    const isActive = (k) => (active === k ? ' active' : '');

    header.className = 'site-header';
    header.innerHTML = `
      <div class="header-inner">
        <div class="header-left">
          <a data-nav="home" class="logo-link" id="brandLogo"></a>
        </div>

        <nav class="header-nav desktop-nav" aria-label="Principal">
          <a data-nav="home" class="${isActive('home').trim()}">Início</a>
          <a data-nav="etiquetas" class="${isActive('etiquetas').trim()}">Etiquetas</a>
          <a data-nav="catalogo" class="${isActive('catalogo').trim()}">Catálogo</a>
        </nav>

        <div class="header-right desktop-nav">
          <a data-nav="whats" target="_blank" rel="noopener" class="btn whats header-cta">WhatsApp</a>
          <div id="headerAuth" class="header-auth"></div>
        </div>

        <button class="menu-toggle" id="menuToggle" type="button" aria-label="Abrir menu">☰</button>
      </div>
    `;

    let mobile = document.getElementById('mobileMenu');
    if (!mobile) {
      mobile = document.createElement('div');
      mobile.id = 'mobileMenu';
      mobile.className = 'mobile-menu';
      header.insertAdjacentElement('afterend', mobile);
    }
    mobile.innerHTML = `
      <a data-nav="home" class="${isActive('home').trim()}">Início</a>
      <a data-nav="etiquetas" class="${isActive('etiquetas').trim()}">Etiquetas</a>
      <a data-nav="catalogo" class="${isActive('catalogo').trim()}">Catálogo</a>
      <a data-nav="whats" target="_blank" rel="noopener" class="btn whats block">WhatsApp</a>
      <div id="mobileAuth" class="mobile-auth"></div>
    `;

    let overlay = document.getElementById('menuOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'menuOverlay';
      overlay.className = 'menu-overlay';
      mobile.insertAdjacentElement('afterend', overlay);
    }
  }

  // Marca da loja atual: estático (config) na hora, depois o que vier do banco
  function applyBrand(b) {
    const cfg = window.APP_CONFIG;
    if (!cfg) return;
    const info = cfg.BRAND_INFO || {};
    const name = (b && b.name) || info.name || 'lhdigital';
    const safeLogo = (u) => (typeof u === 'string' && /^(https:\/\/|assets\/|data:image\/(png|jpeg|webp);)/.test(u) ? u : null);
    const okStrip = (a) => Array.isArray(a) && a.length >= 2 && a.every(c => /^#[0-9a-f]{6}$/i.test(c));
    const logo = safeLogo(b && b.logo_url) || info.logo || null;
    const strip = (b && b.theme && okStrip(b.theme.strip)) ? b.theme.strip : info.strip;

    const link = document.getElementById('brandLogo');
    if (link) {
      link.setAttribute('aria-label', name);
      link.innerHTML = logo
        ? `<img class="logo" src="${esc(cfg.path ? (/^assets\//.test(logo) ? cfg.path(logo) : logo) : logo)}" alt="${esc(name)}">`
        : `<span class="logo-text">${esc(name)}</span>`;
    }
    if (Array.isArray(strip) && strip.length) {
      document.documentElement.style.setProperty('--brand-strip', `linear-gradient(90deg, ${strip.join(', ')})`);
    }
    document.title = document.title.replace(/^[^—]+—/, `${name} —`);
    document.querySelectorAll('[data-brand]').forEach(el => { el.textContent = name; });
    const footer = document.querySelector('body > footer');
    if (footer) footer.textContent = footer.textContent.replace(/©\s*[^—]+—/, `© ${name} —`);
  }

  async function loadBrand() {
    applyBrand(null);
    if (!window.OrdersService) return;
    try {
      const t = await OrdersService.getTenant();
      applyBrand(t);
      if (t.whatsapp_number) {
        window.APP_CONFIG.WHATSAPP_NUMBER = t.whatsapp_number;
        qsZapOverride();
        applyNavHrefs();
      }
    } catch (err) {
      console.warn('Loja não carregou do banco; usando marca padrão.', err);
    }
  }

  function applyNavHrefs() {
    document.querySelectorAll('[data-nav]').forEach(a => {
      const key = a.getAttribute('data-nav');
      const href = navUrl(key);
      if (href && href !== '#') a.href = href;
    });
  }

  function wireMenu() {
    const toggle = document.getElementById('menuToggle');
    const menu = document.getElementById('mobileMenu');
    const overlay = document.getElementById('menuOverlay');
    if (!toggle || !menu || !overlay) return;

    toggle.addEventListener('click', () => {
      menu.classList.toggle('open');
      overlay.classList.toggle('show');
      document.body.style.overflow = menu.classList.contains('open') ? 'hidden' : '';
    });
    overlay.addEventListener('click', () => {
      menu.classList.remove('open');
      overlay.classList.remove('show');
      document.body.style.overflow = '';
    });
  }

  function profileLabel(user) {
    if (!user) return 'Login';
    if (user.role === 'admin') return 'Admin';
    if (user.role === 'partner') return user.partner_name || 'Parceiro';
    return user.email || 'Conta';
  }

  function shortEmail(email) {
    if (!email) return '';
    const [name] = String(email).split('@');
    return name.length > 14 ? name.slice(0, 12) + '…' : name;
  }

  async function renderAuth() {
    const desktop = document.getElementById('headerAuth');
    const mobile = document.getElementById('mobileAuth');
    if (!desktop && !mobile) return;

    let user = null;
    if (window.OrdersService) {
      try { user = await OrdersService.currentUser(); } catch { user = null; }
    }

    const loginHref = navUrl('login');
    const adminHref = navUrl('admin');
    const parceiroHref = navUrl('parceiro');

    if (!user) {
      const loginBtn = `<a class="btn secondary header-login" href="${loginHref}">Login</a>`;
      if (desktop) desktop.innerHTML = loginBtn;
      if (mobile) mobile.innerHTML = `<a class="btn secondary block" href="${loginHref}">Login</a>`;
      return;
    }

    const panelLink = user.role === 'admin'
      ? `<a href="${adminHref}">Admin</a>`
      : `<a href="${parceiroHref}">Meu perfil</a>`;

    const label = user.role === 'admin'
      ? 'Admin'
      : (user.partner_name || shortEmail(user.email) || 'Parceiro');

    if (desktop) {
      desktop.innerHTML = `
        <div class="profile-menu" id="profileMenu">
          <button type="button" class="profile-trigger" id="profileTrigger" aria-expanded="false" aria-haspopup="true">
            <span class="profile-avatar" aria-hidden="true">${esc((label[0] || 'U').toUpperCase())}</span>
            <span class="profile-name">${esc(label)}</span>
            <span class="profile-caret" aria-hidden="true">▾</span>
          </button>
          <div class="profile-dropdown" id="profileDropdown" hidden>
            ${panelLink}
            <button type="button" id="btnHeaderLogout">Sair</button>
          </div>
        </div>`;
      wireProfileMenu(desktop);
    }

    if (mobile) {
      mobile.innerHTML = `
        <div class="mobile-profile">
          <div class="mobile-profile-label">${esc(label)}</div>
          ${panelLink}
          <button type="button" class="btn secondary block" id="btnMobileLogout">Sair</button>
        </div>`;
      mobile.querySelector('#btnMobileLogout')?.addEventListener('click', doLogout);
    }
  }

  function wireProfileMenu(root) {
    const menu = root.querySelector('#profileMenu');
    const trigger = root.querySelector('#profileTrigger');
    const dropdown = root.querySelector('#profileDropdown');
    const logoutBtn = root.querySelector('#btnHeaderLogout');
    if (!menu || !trigger || !dropdown) return;

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dropdown.hidden;
      dropdown.hidden = !open;
      trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      menu.classList.toggle('open', open);
    });

    document.addEventListener('click', (e) => {
      if (!menu.contains(e.target)) {
        dropdown.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        menu.classList.remove('open');
      }
    });

    logoutBtn?.addEventListener('click', doLogout);
  }

  async function doLogout() {
    if (window.OrdersService) await OrdersService.signOut();
    const cfg = window.APP_CONFIG;
    location.href = cfg ? cfg.path('login.html') : 'login.html';
  }

  function qsZapOverride() {
    const qs = new URLSearchParams(location.search);
    if (qs.has('zap') && window.APP_CONFIG) {
      window.APP_CONFIG.WHATSAPP_NUMBER = qs.get('zap').replace(/[^\d]/g, '');
    }
  }

  async function init() {
    qsZapOverride();
    renderHeaderShell();
    applyNavHrefs();
    wireMenu();
    await Promise.all([loadBrand(), renderAuth()]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    esc,
    applyBrand,
    passParams,
    withParams,
    wireMenu,
    applyNavHrefs,
    renderAuth,
    navUrl,
    profileLabel
  };
})();
