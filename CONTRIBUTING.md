# Como Contribuir com o OpenPatch

Obrigado pelo interesse em ajudar o **OpenPatch**! Toda contribuição é bem-vinda, mesmo que você não programe.

## 1. Reportando erros (sem precisar programar)
Abra uma **Issue** informando:
- **Categoria:** Clube, Estádio, Jogador, Técnico, Árbitro ou Imagem/Escudo.
- **ID ou Nome atual no jogo** (um print ajuda muito!).
- **Nome ou informação correta** (e clube atual, se for transferência).

## 2. Enviando correções via Pull Request
Todas as alterações no banco são aplicadas de forma reprodutível a partir dos arquivos JSON em `data/` pelos scripts em `scripts/`:
- **Nomes de clubes:** use sempre o nome futebolístico natural e curto (evite razões sociais longas como *Esporte Clube...* ou *Sociedade Esportiva...*, e só use sufixo `-UF` quando fizer parte da identidade real do clube).
- **Estádios:** use o nome oficial local (sem códigos Wikidata `Q...` ou sufixos de desambiguação).
- **Integridade:** nenhuma alteração pode introduzir duplicatas em clubes, jogadores, técnicos ou árbitros.

## 3. Padrão visual das imagens
- **Escudos de clubes:** `.webp` leve (máx. `256×256`), obrigatoriamente com **fundo transparente**.
- **Faces (jogadores, técnicos e árbitros):** `.webp` leve (`256×256`, proporção 1:1), rosto de frente do ombro para cima, **fundo branco puro (`#FFFFFF`)**, sem fotos de ação ou fundo colorido.
- **Estádios:** `.webp` leve (`400px` de largura), preferindo **fachada externa**.
