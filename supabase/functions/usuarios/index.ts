// Edge Function "usuarios": cria logins e troca senhas (precisa da chave service_role, que só
// existe aqui no servidor). Quem pode o quê é decidido no banco; esta função só confere.
//
//   { target: 'admin', email, password }          cria login de painel     (administrador geral)
//   { target: 'admin', user_id, password }        troca a senha            (administrador geral)
//   { target: 'partner', partner_id, password }   cria login ou troca a senha do parceiro
//                                                 (quem tem permissão de parceiros na loja dele)
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (status: number, error: string) => reply(status, { error });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail(405, 'Método inválido');

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
    const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, noSession);
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      ...noSession,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: who } = token ? await service.auth.getUser(token) : { data: { user: null } };
    if (!who.user) return fail(401, 'Entre de novo no admin');

    const body = await req.json().catch(() => ({}));
    const password = String(body.password || '');
    if (password.length < 8) return fail(400, 'A senha precisa ter pelo menos 8 caracteres');

    const create = async (email: string) => {
      const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
      if (!error) return reply(200, { user_id: data.user.id, created: true });
      if (error.code === 'email_exists') return reply(200, { existed: true });
      return fail(400, error.message);
    };
    const setPassword = async (id: string) => {
      const { error } = await service.auth.admin.updateUserById(id, { password });
      return error ? fail(400, error.message) : reply(200, { user_id: id, updated: true });
    };
    const isPanelUser = async (id: string) => {
      const { data, error } = await service.from('admins').select('user_id').eq('user_id', id).maybeSingle();
      if (error) throw error;
      return Boolean(data);
    };

    if (body.target === 'admin') {
      const { data: isSuper } = await caller.rpc('is_super_admin');
      if (isSuper !== true) return fail(403, 'Só o administrador geral gerencia usuários');
      if (body.user_id) {
        if (!(await isPanelUser(String(body.user_id)))) return fail(404, 'Usuário não encontrado');
        return await setPassword(String(body.user_id));
      }
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, 'E-mail inválido');
      return await create(email);
    }

    if (body.target === 'partner') {
      const { data: p, error } = await service.from('partners')
        .select('id, tenant_id, email, user_id').eq('id', String(body.partner_id || '')).maybeSingle();
      if (error) throw error;
      const { data: allowed } = p
        ? await caller.rpc('admin_can', { t: p.tenant_id, perm: 'partners' })
        : { data: false };
      if (!p || allowed !== true) return fail(403, 'Sem permissão para este parceiro');
      if (p.user_id) {
        if (await isPanelUser(p.user_id)) return fail(403, 'Este login é de um usuário do painel');
        return await setPassword(p.user_id);
      }
      if (!p.email) return fail(400, 'Informe o e-mail do parceiro');
      return await create(String(p.email).toLowerCase()); // o gatilho do banco liga pelo e-mail
    }

    return fail(400, 'Pedido inválido');
  } catch (err) {
    console.error(err);
    return fail(500, 'Erro interno ao gerenciar o login');
  }
});
