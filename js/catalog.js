/* Catálogo único de personagens/temas.
   Usado pelo simulador (etiquetas.html), catálogo (catalogo.html) e admin (geração do PDF).
   - id: chave salva no pedido (personagem_id) e usada no ?personagem= da URL
   - arquivo: imagem em assets/personagens/ (pode diferir do id, ex.: sonic → sonic2.png)
   - preview: imagem do card em assets/etiquetas/<id>_preview.png
   - cor: cor padrão de texto + borda */
window.CATALOG = (() => {
  const ITEMS = [
    I('bluey', 'Bluey', 'Desenhos & Séries', 'Tier A', ['azul', 'família'], '#92C6EB'),
    I('chase', 'Chase', 'Desenhos & Séries', 'Tier A', ['infantil', 'patrulha canina'], '#1B2B4E'),
    I('skye', 'Skye', 'Desenhos & Séries', 'Tier A', ['infantil', 'patrulha canina'], '#EC5986'),
    I('skye2', 'Skye (variante)', 'Desenhos & Séries', 'Tier A', ['infantil', 'patrulha canina'], '#EC5986'),
    I('marshal', 'Marshall', 'Desenhos & Séries', 'Tier A', ['infantil', 'patrulha canina'], '#E5050F'),
    I('peppa', 'Peppa', 'Desenhos & Séries', 'Tier A', ['infantil'], '#FFB0DF'),
    I('gabbys', 'Gabby’s Dollhouse', 'Desenhos & Séries', 'Tier B', ['lilás'], '#A600E2'),
    I('frozen', 'Frozen (Elsa)', 'Desenhos & Séries', 'Tier B', ['aquarela', 'azul'], '#6ED3E0'),
    I('moana', 'Moana', 'Desenhos & Séries', 'Tier B', ['tropical'], '#D63A2E'),
    I('barbie', 'Barbie', 'Desenhos & Séries', 'Tier B', ['rosa'], '#E240A3'),
    I('ladybug', 'Ladybug', 'Desenhos & Séries', 'Tier B', ['vermelho', 'bolinhas'], '#E5050F'),
    I('stitch', 'Stitch', 'Desenhos & Séries', 'Tier B', ['kawaii'], '#4A7BB5'),
    I('stitch-angel', 'Stitch & Angel', 'Desenhos & Séries', 'Tier B', ['kawaii'], '#E39EC7'),
    I('galinha-pintadinha', 'Galinha Pintadinha', 'Desenhos & Séries', 'Tier A', ['infantil', 'música'], '#0D80BF'),
    I('baby-shark', 'Baby Shark', 'Desenhos & Séries', 'Tier B', ['infantil', 'música'], '#FAD61E'),
    I('princesa-sofia', 'Princesa Sofia', 'Desenhos & Séries', 'Tier B', ['princesa', 'lilás'], '#A600E2'),
    I('guerreiraskpop', 'Guerreiras do KPop', 'Desenhos & Séries', 'Tier B', ['infantil', 'rosa'], '#EC268F'),
    I('homem-aranha', 'Homem-Aranha', 'Super-heróis', 'Tier A', ['hq', 'vermelho'], '#E5050F'),
    I('homem-aranha2', 'Homem-Aranha (variante)', 'Super-heróis', 'Tier A', ['hq'], '#CF2A20'),
    I('homem-ferro', 'Homem de Ferro', 'Super-heróis', 'Tier A', ['vingadores', 'vermelho'], '#E5050F'),
    I('hulk', 'Hulk', 'Super-heróis', 'Tier A', ['vingadores', 'verde'], '#5C8F4C'),
    I('capitao-america', 'Capitão América', 'Super-heróis', 'Tier A', ['vingadores', 'azul'], '#0D80BF'),
    I('hulk-baby', 'Hulk Baby', 'Super-heróis', 'Tier B', ['vingadores', 'fofo'], '#5C8F4C'),
    I('minecraft', 'Minecraft', 'Jogos', 'Tier A', ['pixel'], '#4DAC22'),
    I('roblox', 'Roblox', 'Jogos', 'Tier A', ['avatar'], '#E5050F'),
    // sonic/sonic2: arquivos trocados de propósito (o "Sonic" principal usa a arte em alta)
    I('sonic', 'Sonic', 'Jogos', 'Tier A', ['velocidade', 'anéis'], '#14489F', 'sonic2.png'),
    I('sonic2', 'Sonic (variante)', 'Jogos', 'Tier A', ['velocidade', 'anéis'], '#3C6DFB', 'sonic.png'),
    I('mario', 'Super Mario', 'Jogos', 'Tier A', ['clássico'], '#E5050F'),
    I('luigi', 'Luigi', 'Jogos', 'Tier A', ['clássico'], '#4DAC22'),
    I('pikachu', 'Pikachu', 'Jogos', 'Tier A', ['pokemon', 'amarelo'], '#FAD61E'),
    I('bulbasaur', 'Bulbasaur', 'Jogos', 'Tier A', ['pokemon', 'verde'], '#79A75B'),
    I('squirtle', 'Squirtle', 'Jogos', 'Tier A', ['pokemon', 'azul'], '#52A3A9'),
    I('charmander', 'Charmander', 'Jogos', 'Tier A', ['pokemon', 'laranja'], '#F47932'),
    I('eevee', 'Eevee', 'Jogos', 'Tier A', ['pokemon', 'marrom'], '#BD8946'),
    I('gremio', 'Grêmio', 'Times', 'Tier A', ['futebol', 'azul'], '#0D80BF'),
    I('inter', 'Inter', 'Times', 'Tier A', ['futebol', 'vermelho'], '#E5050F'),
    I('mcqueen', 'McQueen', 'Carros & Veículos', 'Tier A', ['corrida'], '#E5050F'),
    I('carro-azul', 'Carro Azul', 'Carros & Veículos', 'Tier A', ['esportivo'], '#2A7CD3'),
    I('carro-laranja', 'Carro Laranja', 'Carros & Veículos', 'Tier A', ['muscle'], '#F58634'),
    I('minnie', 'Minnie', 'Fofo/Cute', 'Tier A', ['poás', 'rosa'], '#E5050F'),
    I('mickey', 'Mickey', 'Fofo/Cute', 'Tier A', ['clássico'], '#E5050F'),
    I('hello-kitty', 'Hello Kitty', 'Fofo/Cute', 'Tier B', ['candy'], '#EE3E41'),
    I('mickey-rosto', 'Mickey (rosto)', 'Fofo/Cute', 'Tier B', ['clássico'], '#E5050F'),
    I('minnie-rosto', 'Minnie (rosto)', 'Fofo/Cute', 'Tier B', ['poás'], '#E5050F'),
    I('unicornio', 'Unicórnio', 'Neutros', 'Tier C', ['pastel'], '#DFAFF6'),
    I('unicornio2', 'Unicórnio 2', 'Neutros', 'Tier C', ['pastel'], '#EC268F'),
    I('capivara', 'Capivara', 'Neutros', 'Tier A', ['meme', 'brasil'], '#F58634'),
    I('cowboy', 'Cowboy', 'Neutros', 'Tier B', ['temático'], '#A96A23'),
    I('dino', 'Dino', 'Neutros', 'Tier B', ['dinossauro', 'verde'], '#4DAC22'),
    I('dinossauro', 'Dinossauro', 'Neutros', 'Tier B', ['dino', 'jurassic'], '#4DAC22'),
  ];

  function I(id, nome, segmento, tier, tags = [], cor = null, arquivo = null) {
    return { id, nome, segmento, tier, tags, cor, arquivo: arquivo || `${id}.png` };
  }

  const byId = new Map(ITEMS.map(it => [it.id, it]));

  return {
    ITEMS,
    SEGMENTOS: [...new Set(ITEMS.map(it => it.segmento))],
    get: (id) => byId.get(id) || null,
    imageUrl: (id) => {
      const it = byId.get(id);
      return it ? `assets/personagens/${it.arquivo}` : null;
    },
    thumbUrl: (id) => {
      const it = byId.get(id);
      return it ? `assets/personagens/thumbs/${it.arquivo}` : null;
    },
    previewUrl: (id) => `assets/etiquetas/${id}_preview.png`
  };
})();
