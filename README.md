# OpenPatch (FootSim)

**OpenPatch** é um projeto aberto e colaborativo da comunidade para o jogo **FootSim**, focado em oferecer uma base de dados real fiel, gráficos leves padronizados em `.webp` e integridade técnica rigorosa (zero duplicatas, zero arquivos corrompidos).

> **Versão atual:** `v0.1 Beta` (124,9 MB)
> **Base oficial compatível:** FootSim `1.5.32` (`schema 160`, referência 01/12/2026)

---

## O que está incluído na v0.1 Beta

### Banco de Dados (nomes reais — 0 duplicatas)
| Categoria | Nomes Reais | Cobertura |
|---|---:|---:|
| **Clubes** | 1.352 / 1.353 | 99,9% |
| **Estádios** | 1.352 / 1.352 | 100% |
| **Patrocinadores** | 142 / 142 | 100% |
| **Competições** | 105 / 105 | 100% |
| **Jogadores** | 39.541 / 47.091 | ~100% dos atletas reais* |
| **Técnicos** | 1.156 / 1.491 | 77,5% |
| **Árbitros** | 817 / 1.756 | 46,5% |

*\*Os ~7.500 jogadores restantes da base oficial são preenchimentos genéricos (`quality-player-*`) gerados pelo próprio jogo.*

### Pacote Gráfico (`.webp` leves e padronizados — 29.802 arquivos)
- **Faces de jogadores:** 25.787 (padrão estúdio `256×256` 1:1, fundo branco puro `#FFFFFF`, tratamento de cor profissional, ~6 KB por face)
- **Faces de técnicos:** 629 (mesmo padrão estúdio `256×256` fundo branco)
- **Faces de árbitros:** 331 (mesmo padrão estúdio `256×256` fundo branco)
- **Escudos de clubes:** 1.324 / 1.353 (97,9% — todos com fundo transparente)
- **Estádios:** 1.280 / 1.352 (94,7% — `400px` WebP leve)
- **Escudos de seleções/federações:** 204 / 204 (100%)
- **Patrocinadores:** 142 / 142 (100%)
- **Competições:** 105 / 105 (100%)

---

## Como instalar

1. Acesse a aba **[Releases](../../releases)** e baixe o arquivo `OpenPatch v0.1 Beta.fsim`.
2. Abra o **FootSim**, vá em **Editor** → **Importar `.fsim`** (ou selecione a base comunitária ao criar um novo save).
3. Selecione `OpenPatch v0.1 Beta.fsim` e aguarde a importação automática dos gráficos.

---

## Como contribuir

O **OpenPatch** é um projeto aberto e recebe ajuda de qualquer pessoa da comunidade! Veja [CONTRIBUTING.md](CONTRIBUTING.md) para detalhes sobre como:
- Reportar um nome errado, escudo incorreto ou jogador transferido abrindo uma **Issue**.
- Enviar correções diretas nos arquivos JSON de patches via **Pull Request**.
- Ajudar a completar os últimos **29 escudos de clubes**, ampliar técnicos/árbitros ou enviar **fachadas externas** de estádios.

---

## Aviso de Direitos Autorais e Uso Sem Fins Lucrativos

Este projeto é uma iniciativa independente de fãs, **totalmente gratuita e sem fins lucrativos**, criada exclusivamente para uso pessoal e comunitário no jogo FootSim. Todos os nomes de clubes, competições, atletas, marcas, escudos e imagens pertencem aos seus respectivos proprietários legais. Nenhuma monetização, venda ou exploração comercial é autorizada. Caso algum detentor de direitos solicite a remoção de qualquer material, o conteúdo será retirado imediatamente.
