# OpenPatch (FootSim)

**OpenPatch** é um projeto aberto e colaborativo da comunidade para o jogo **FootSim**, focado em oferecer uma base de dados real fiel, gráficos leves padronizados em `.webp` e integridade técnica rigorosa (zero duplicatas, zero arquivos corrompidos).

> **Versão atual:** `v0.3 Beta` (`OpenPatch-0.3.0.fsim`, ~124 MB, `database.db` = 47,09 MB)
> **Base oficial compatível:** FootSim `1.5.32` (`schema 160`, referência 2026)

---

## O que está incluído na v0.2 Beta

### Banco de Dados (nomes reais — 0 duplicatas)
| Categoria | Nomes Reais | Cobertura |
|---|---:|---:|
| **Clubes** | **1.353 / 1.353** | **100%** |
| **Estádios** | **1.352 / 1.352** | **100%** |
| **Patrocinadores** | **142 / 142** | **100%** |
| **Competições** | **105 / 105** | **100%** |
| **Jogadores** | **39.541 / 47.091** | ~100% dos atletas reais* |
| **Técnicos** | **1.156 / 1.491** | 77,5% |
| **Árbitros** | **817 / 1.756** | 46,5% |

*\*Os ~7.500 jogadores restantes da base oficial são preenchimentos genéricos (`quality-player-*`) gerados pelo próprio jogo.*

### Pacote Gráfico (`.webp` leves e padronizados — 29.963 arquivos)
- **Escudos de clubes:** **1.353 / 1.353 (100%!)** — todos verificados com fundo transparente
- **Faces de jogadores:** **25.923** (padrão estúdio `192×192` 1:1, fundo branco puro `#FFFFFF`, tratamento de cor profissional, média de ~2,9 KB por face)
- **Faces de técnicos:** **629** (mesmo padrão estúdio `192×192` fundo branco)
- **Faces de árbitros:** **331** (mesmo padrão estúdio `192×192` fundo branco)
- **Estádios:** **1.280 / 1.352** (94,7% — `360px` WebP leve)
- **Escudos de seleções/federações:** **204 / 204 (100%)**
- **Patrocinadores:** **138** (ASCII-safe para compatibilidade total com validadores)
- **Competições:** **105 / 105 (100%)**

---

## Como instalar

1. Acesse a aba **[Releases](../../releases)** e baixe o arquivo `OpenPatch-0.2.0.fsim`.
2. Abra o **FootSim**, vá em **Editor** → **Importar `.fsim`** (ou selecione a base comunitária ao criar um novo save).
3. Selecione `OpenPatch-0.2.0.fsim` e aguarde a importação automática dos gráficos.

---

## Como contribuir

O **OpenPatch** é um projeto aberto e recebe ajuda de qualquer pessoa da comunidade! Veja [CONTRIBUTING.md](CONTRIBUTING.md) para detalhes sobre como:
- Reportar um nome errado, escudo incorreto ou jogador transferido abrindo uma **Issue**.
- Enviar correções diretas nos arquivos JSON de patches via **Pull Request**.
- Ajudar com uma exportação CSV do **FM26**, nomes/faces de **técnicos e árbitros**, ou **fachadas externas** de estádios.

---

## Aviso de Direitos Autorais e Uso Sem Fins Lucrativos

Este projeto é uma iniciativa independente de fãs, **totalmente gratuita e sem fins lucrativos**, criada exclusivamente para uso pessoal e comunitário no jogo FootSim. Todos os nomes de clubes, competições, atletas, marcas, escudos e imagens pertencem aos seus respectivos proprietários legais. Nenhuma monetização, venda ou exploração comercial é autorizada. Caso algum detentor de direitos solicite a remoção de qualquer material, o conteúdo será retirado imediatamente.
