# lhdigital — etiquetas escolares

Site no **GitHub Pages** + pedidos no **Supabase** (ou modo demo em `localStorage`).

Live: https://luissauthier.github.io/lhdigital-etiquetas/

## Páginas

| Rota | Função |
|------|--------|
| `index.html` | Início / produtos |
| `etiquetas.html` | Personalizar + confirmar pedido → WhatsApp |
| `catalogo.html` | Temas → abre o pedido com o tema escolhido |
| `admin.html` | Lista pedidos + **Gerar PDF da arte** |
| `parceiro.html` | Painel do parceiro: saldo, Pix, link para clientes, preços dele e pedidos |

## Fluxo

1. Cliente/papelaria monta o pedido em **Etiquetas**
2. **Confirmar pedido** grava no banco (ou local) e abre Whats com nº + resumo
3. No **Admin**, você abre o pedido e gera o PDF A3 na faca (`svgGenerator.js`)

## Demo sem Supabase (só localhost)

Abra qualquer página com `?demo=1` em `localhost` (desliga com `?demo=0`). Pedidos e configurações ficam no `localStorage`.

- Admin: `admin@lhdigital.local` / `admin123`
- Parceiro: `parceiro@lhdigital.local` / `parceiro123`

## Lojas (white-label)

Um código e um Supabase para várias lojas (`lhdigital`, `centergraf`, …).

- **Qual loja o site mostra:** `?loja=<id>` na URL (fica na sessão), senão o domínio
  (lista `hosts` em [`js/config.js`](js/config.js)), senão `lhdigital`.
- **Marca:** nome, logo e faixa colorida padrão em `js/config.js` → `TENANTS`;
  logos em `assets/tenants/<id>/`. O banco pode sobrescrever nome e WhatsApp.
- **Preços, Pix e WhatsApp:** no **Admin → Loja**, por loja (tabela `tenants`).
  O site público não mostra preço nem Pix, e o banco não os entrega a visitantes (só `store_info`/`partner_info`).
  O servidor grava o preço de referência no pedido (`create_order`); o admin pode trocar pelo valor combinado.
- **Cliente:** nome e WhatsApp são obrigatórios em todo pedido, com loja, parceiro e origem gravados.
- **Link do parceiro:** `?loja=<id>&parceiro=<codigo>` (código gerado do nome). Pedido entra no nome do parceiro
  como `aguardando`; só produz e soma no saldo quando ele clica em "Mandar produzir" (ou o admin libera). O site
  usa o WhatsApp do parceiro, se cadastrado.
- **Quem vê o quê:**
  - administrador geral = todas as lojas e o cadastro de usuários
  - acesso por loja = só as lojas marcadas, com permissão para pedidos, configurações e/ou parceiros
    (a gráfica não vê os pedidos da lhdigital; o administrador geral baixa o PDF e envia para ela)
  - parceiro = só os próprios pedidos; o pedido dele vai para a loja dele, em qualquer domínio
- **Logo e cores da faixa:** no **Admin → Loja**, seção "Aparência" (logo PNG/JPG/WEBP até 1 MB, de 2 a 5 cores).
  O logo vai para o bucket público `brand-assets/<loja>/`; sem logo salvo, usa o padrão de `js/config.js`.
- **Parceiros:** cadastrados no **Admin → Parceiros da loja** (nome, e-mail, preço próprio por cartela;
  vazio = preço da loja). Acesso: preencha e-mail e senha no próprio cadastro.
- **Usuários do painel:** no **Admin → Usuários e permissões** (só administrador geral). Os logins são criados
  pela Edge Function [`usuarios`](supabase/functions/usuarios/index.ts).

Nova loja: adicione em `TENANTS` (config.js) e insira em `public.tenants` (super-admin).

## Prévia = PDF

`js/labelLayout.js` tem as medidas (mm) usadas tanto pela prévia quanto pelo PDF.
Para ajustar borda, fonte ou imagem, mude só ali. PDF: pág. 1 arte a 300 dpi, pág. 2 faca (referência).

## Catálogo

Personagens/temas ficam só em `js/catalog.js`. Imagem em `assets/personagens/`,
miniatura em `assets/personagens/thumbs/`, card em `assets/etiquetas/<id>_preview.png`.

## Ativar Supabase

1. Crie o projeto em https://supabase.com e preencha URL + anon key em [`js/config.js`](js/config.js)
2. Rode [`supabase/schema.sql`](supabase/schema.sql) no SQL Editor (pode rodar de novo a cada atualização)
3. Edge Functions → Deploy a new function → Via Editor: nome `usuarios`, cole
   [`supabase/functions/usuarios/index.ts`](supabase/functions/usuarios/index.ts). Depois, nas configurações da
   função, desligue "Verify JWT with legacy secret" (a própria função confere o login; o projeto usa chaves ES256)
4. Só na primeira vez: crie o seu login em Authentication e rode o `insert` comentado no fim do schema
5. Entre no admin, defina preços, Pix e WhatsApp de cada loja e cadastre os demais usuários

## Backup do catálogo antigo

Branch: `backup/catalogo-antes-centergraf`
