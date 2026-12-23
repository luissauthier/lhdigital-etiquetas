/* Configuração do site — preencha SUPABASE_* após criar o projeto no Supabase.
   Enquanto as chaves estiverem vazias, pedidos ficam em localStorage (modo demo). */
window.APP_CONFIG = (() => {
  const pathParts = location.pathname.split('/').filter(Boolean);
  // GitHub Pages project site: /lhdigital-etiquetas/...
  const isProjectPages = pathParts[0] === 'lhdigital-etiquetas';
  const BASE = isProjectPages ? '/lhdigital-etiquetas' : '';

  // Modo demo (localStorage, sem Supabase) só em localhost: abra com ?demo=1 (?demo=0 desliga).
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const qsDemo = new URLSearchParams(location.search).get('demo');
  if (isLocal && qsDemo === '1') sessionStorage.setItem('lhdigital_demo', '1');
  if (qsDemo === '0') sessionStorage.removeItem('lhdigital_demo');
  const FORCE_DEMO = isLocal && sessionStorage.getItem('lhdigital_demo') === '1';

  /* ---- Lojas (white-label) ----
     Marca padrão de cada loja. O banco (tabela tenants) pode sobrescrever nome, logo, tema,
     WhatsApp, Pix e preços. A loja é escolhida por:
       1) ?loja=<id> na URL (fica salvo na sessão; útil em localhost e previews do Vercel)
       2) hostname (lista "hosts" abaixo)
       3) DEFAULT_TENANT */
  const TENANTS = {
    lhdigital: {
      name: 'lhdigital',
      logo: null, // sem logo: mostra o nome
      hosts: ['lhdigital', 'luissauthier.github.io'],
      whatsapp: '5551993745430',
      strip: ['#f6e64b', '#37a9e1', '#f05397']
    },
    centergraf: {
      name: 'Centergraf',
      logo: 'assets/tenants/centergraf/logo.png',
      hosts: ['centergraf'],
      whatsapp: '5551993745430',
      strip: ['#f6e64b', '#37a9e1', '#f05397']
    }
  };
  const DEFAULT_TENANT = 'lhdigital';

  function resolveTenant() {
    const qsLoja = new URLSearchParams(location.search).get('loja');
    if (qsLoja && TENANTS[qsLoja]) sessionStorage.setItem('lhdigital_loja', qsLoja);
    const saved = sessionStorage.getItem('lhdigital_loja');
    if (saved && TENANTS[saved]) return saved;
    const host = location.hostname.toLowerCase();
    const found = Object.entries(TENANTS).find(([, t]) => t.hosts.some(h => host.includes(h)));
    return found ? found[0] : DEFAULT_TENANT;
  }

  // Link do parceiro para os clientes dele: ?loja=<id>&parceiro=<codigo> (fica na sessão).
  // Abrir um link só com ?loja= sai do link do parceiro.
  function resolvePartner() {
    const qs = new URLSearchParams(location.search);
    const code = (qs.get('parceiro') || '').toLowerCase();
    if (/^[a-z0-9-]{2,60}$/.test(code)) sessionStorage.setItem('lhdigital_parceiro', code);
    else if (qs.has('loja')) sessionStorage.removeItem('lhdigital_parceiro');
    return sessionStorage.getItem('lhdigital_parceiro') || null;
  }

  const TENANT = resolveTenant();
  const PARTNER_CODE = resolvePartner();
  const BRAND_INFO = TENANTS[TENANT];

  return {
    TENANT,
    PARTNER_CODE,
    PARTNER: null, // nome e WhatsApp do parceiro do link (site.js preenche)
    TENANTS,
    BRAND: BRAND_INFO.name,
    BRAND_INFO,
    BASE,
    WHATSAPP_NUMBER: BRAND_INFO.whatsapp,
    // Fallback do Pix; o valor real é definido no admin (tabela tenants)
    PIX_KEY: '',
    // Cole URL e anon key do projeto Supabase (Settings → API)
    SUPABASE_URL: 'https://dsrnuiibkwbcaaxsfcik.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRzcm51aWlia3diY2FheHNmY2lrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MTA4NTgsImV4cCI6MjEwNzA4Njg1OH0.wRNrwUpYjLzykgpZ3_rKjgkctc4pA0HQZLz5Q-P5cvo',
    path(file) {
      if (!file) return BASE + '/';
      return BASE + '/' + String(file).replace(/^\//, '');
    },
    supabaseConfigured() {
      return !FORCE_DEMO && Boolean(this.SUPABASE_URL && this.SUPABASE_ANON_KEY);
    }
  };
})();
