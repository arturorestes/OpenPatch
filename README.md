# OpenPatch (FootSim)

**OpenPatch** é um projeto aberto e colaborativo da comunidade para o jogo **FootSim**, focado em oferecer uma base de dados real fiel, gráficos leves padronizados em `.webp` e integridade técnica rigorosa (zero duplicatas, zero arquivos corrompidos).

> **Versão atual:** `v0.4.2` (`OpenPatch-0.4.2.fsim`, 130,60 MB, `database.db` = 48,59 MB)
> **Base oficial compatível:** FootSim `1.5.32` (`schema 160`, referência 2026)

---

## O que está incluído na v0.4.2

### Banco de Dados (nomes reais — 0 duplicatas)
| Categoria | Nomes Reais | Cobertura |
|---|---:|---:|
| **Clubes** | **1.353 / 1.353** | **100%** |
| **Estádios** | **1.352 / 1.352** | **100%** |
| **Patrocinadores** | **142 / 142** | **100%** |
| **Competições** | **105 / 105** | **100%** |
| **Jogadores** | **42.355 / 45.203** | **93,7%*** |
| **Técnicos** | **1.234 / 1.491** | **82,8%** |
| **Árbitros** | **949 / 1.756** | **54,0%** |

*\*Inclui jovens promessas e atletas reais adicionados do FM27; preenchimentos genéricos (`quality-player-*`) sem face em clubes completos e agentes livres já foram removidos com segurança.*

### Pacote Gráfico (`.webp` leves e padronizados — 31.468 arquivos)
- **Escudos de clubes:** **1.353 / 1.353 (100%!)** — todos verificados com fundo transparente
- **Faces de jogadores:** **27.323** (padrão estúdio `192×192` 1:1, fundo branco puro `#FFFFFF`, tratamento de cor profissional, média de ~2,9 KB por face)
- **Faces de técnicos:** **665** (mesmo padrão estúdio `192×192` fundo branco)
- **Faces de árbitros:** **331** (mesmo padrão estúdio `192×192` fundo branco)
- **Estádios:** **1.349 / 1.352** (99,8% — `360×240` WebP leve, com **454** vistas aéreas/fachadas externas catalogadas)
- **Escudos de seleções/federações:** **204 / 204 (100%)**
- **Patrocinadores:** **138** (ASCII-safe para compatibilidade total com validadores)
- **Competições:** **105 / 105 (100%)**

---

## Como instalar

1. Acesse a aba **[Releases](../../releases)** e baixe o arquivo `OpenPatch-0.4.2.fsim`.
2. Abra o **FootSim**, vá em **Editor** → **Importar `.fsim`** (ou selecione a base comunitária ao criar um novo save).
3. Selecione `OpenPatch-0.4.2.fsim` e aguarde a importação automática dos gráficos.

---

## Como contribuir

O **OpenPatch** é um projeto aberto e recebe ajuda de qualquer pessoa da comunidade! Veja [CONTRIBUTING.md](CONTRIBUTING.md) para detalhes sobre como:
- Reportar um nome errado, escudo incorreto ou jogador transferido abrindo uma **Issue**.
- Enviar correções diretas nos arquivos JSON de patches via **Pull Request**.
- Ajudar com uma exportação CSV do **FM26**, nomes/faces de **técnicos e árbitros**, ou **fachadas externas** de estádios.

---

## Aviso de Direitos Autorais e Uso Sem Fins Lucrativos

Este projeto é uma iniciativa independente de fãs, **totalmente gratuita e sem fins lucrativos**, criada exclusivamente para uso pessoal e comunitário no jogo FootSim. Todos os nomes de clubes, competições, atletas, marcas, escudos e imagens pertencem aos seus respectivos proprietários legais. Nenhuma monetização, venda ou exploração comercial é autorizada. Caso algum detentor de direitos solicite a remoção de qualquer material, o conteúdo será retirado imediatamente.
