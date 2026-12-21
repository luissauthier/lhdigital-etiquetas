# lhdigital — etiquetas escolares

Site no **GitHub Pages** + pedidos no **Supabase** (ou modo demo em `localStorage`).

Live: https://luissauthier.github.io/lhdigital-etiquetas/

## Páginas

| Rota | Função |
|------|--------|
| `index.html` | Início / produtos |
| `etiquetas.html` | Personalizar + confirmar pedido → WhatsApp |
| `catalogo.html` | Catálogo → volta ao pedido com tema |
| `admin.html` | Lista pedidos + **Gerar PDF da arte** |
| `parceiro.html` | Login papelaria, saldo e Pix |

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
  O cliente não digita valor: o preço é aplicado pelo servidor (`create_order`) e fica gravado no pedido.
- **Quem vê o quê:**
  - admin com `tenant_id` vazio = super-admin (todas as lojas)
  - admin de uma loja = só os pedidos dela (a gráfica não vê os pedidos da lhdigital;
    o super-admin baixa o PDF e envia para a gráfica)
  - parceiro = só os próprios pedidos; o pedido dele vai para a loja dele, em qualquer domínio
- **Logo e cores da faixa:** no **Admin → Loja**, seção "Aparência" (logo PNG/JPG/WEBP até 1 MB, de 2 a 5 cores).
  O logo vai para o bucket público `brand-assets/<loja>/`; sem logo salvo, usa o padrão de `js/config.js`.
- **Parceiros:** cadastrados no **Admin → Parceiros da loja** (nome, e-mail, preço próprio por cartela;
  vazio = preço da loja). Acesso: criar o usuário no Supabase (Authentication → Add user, mesmo e-mail,
  "Auto Confirm") — ele é ligado ao parceiro automaticamente pelo e-mail.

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
3. Auth → crie os usuários (você, admin da gráfica, parceiros)
4. Rode os `insert`s comentados no fim do schema com os UUIDs (super-admin, admin de loja, parceiros)
5. Entre no admin e defina preços, Pix e WhatsApp de cada loja

## Backup do catálogo antigo

Branch: `backup/catalogo-antes-centergraf`
