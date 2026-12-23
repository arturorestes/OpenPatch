# OpenPatch (FootSim)

**OpenPatch** é um projeto aberto e colaborativo da comunidade para o jogo **FootSim**, focado em oferecer uma base de dados real fiel, gráficos leves padronizados em `.webp` e integridade técnica rigorosa (zero duplicatas óbvias, zero arquivos corrompidos e elencos 100% jogáveis).

> **Versão atual:** [`v0.8.4-beta`](https://github.com/arturorestes/OpenPatch/releases/tag/v0.8.4-beta)  
> **Base oficial compatível:** FootSim `1.5.32` (`schema 160`, referência 2026)  
> **Edições disponíveis:** **OpenPatch Full** (`140,06 MB`) e **OpenPatch Lite** (`43,42 MB`)

---

## Qual edição escolher?

| Edição | Arquivo | Tamanho | `database.db` | O que inclui |
|---|---|---:|---:|---|
| **OpenPatch Full** | `OpenPatch-0.8.4.fsim` | **140,06 MB** | 46,81 MB | Base real completa + escudos, competições, patrocinadores, seleções, estádios e **faces fotográficas de estúdio** |
| **OpenPatch Lite** | `OpenPatch-Lite-0.8.4.fsim` | **43,42 MB** | 45,76 MB | **Exatamente o mesmo banco de dados**, escudos, competições, patrocinadores, seleções e estádios — **sem faces fotográficas** (preserva a arte procedural do jogo) |

---

## O que está incluído na v0.8.4

### Banco de Dados (`0` erros de integridade, `0` clubes `< 15` atletas, `0` clubes sem goleiro)
| Categoria | Total no Banco | Observações |
|---|---:|---|
| **Clubes** | **1.353** | 100% reais, 487 nomes normalizados para uso comum, 53 kits/cores corrigidos (`bad_colors = 0`) |
| **Estádios** | **1.271** | **100% auditados e concluídos**, duplicatas unificadas, vínculos errados corrigidos |
| **Patrocinadores** | **142** | 100% reais (`138` com arquivo `.webp` ASCII-safe empacotado) |
| **Competições** | **105** | 100% reais (estaduais BR, ligas sul-americanas, A-League, CAF, etc.) |
| **Seleções / Federações** | **204** | 100% reais |
| **Jogadores** | **44.486** | `41.716` não-filler (`93,8%`), incluindo **`2.793` atletas/jovens do FM27** e transferências/salários sincronizados |
| **Técnicos** | **1.491** | **`1.446 / 1.491` (`97,0%`) nomes reais**, 0 duplicatas |
| **Árbitros** | **1.742** | **`1.742 / 1.742` (`100%`) nomes reais**, 0 duplicatas, `bad_ref_dob = 0` |

### Pacote Gráfico (`.webp` leves e padronizados)
- **Escudos de clubes:** **1.353 / 1.353 (100%)** — fundo transparente verificado (`192×192`)
- **Estádios:** **1.271 / 1.271 (100%)** — `360×240` RGB WebP (`hasAlpha = 0`), auditados visualmente
- **Escudos de seleções/federações:** **204 / 204 (100%)**
- **Competições:** **105 / 105 (100%)** — 22 logos revisadas/substituídas na `v0.7.0`
- **Patrocinadores:** **138** (ASCII-safe para compatibilidade total com validadores)
- **Faces de jogadores *(apenas Full)*:** **30.854** (`192×192` fundo `#FFFFFF`, `0` MD5 duplicados)
- **Faces de técnicos *(apenas Full)*:** **1.111** (`192×192` fundo `#FFFFFF`, `74,5%`)
- **Faces de árbitros *(apenas Full)*:** **1.138** (`192×192` fundo `#FFFFFF`, `65,3%`)

---

## Principais destaques até a v0.8.4

- **v0.8.0–v0.8.4 — Estádios 100%, Árbitros 100% e Técnicos 97%:** auditoria visual integral dos `1.271` estádios (`49/49` problemas resolvidos, `7` erros de vínculo corrigidos, `230/245` fotos reais atualizadas segundo preferências de enquadramento, `26` estádios finais concluídos → **`1.271 / 1.271` com `hasAlpha = 0`**); **`+93` árbitros reais (`100%`)** e **`+80` técnicos reais (`97,0%`)**.

- **v0.7.6 — Sync oficial FootSim (`players.csv`):** `23.814` salários reequilibrados (`+47` preenchidos de `NULL/<=0`), `1.081` transferências aplicadas com trava antiduplicata e proteção contra rebaixamento indevido de reservas/jovens, e `832` datas de contrato atualizadas.
- **v0.7.5 — Escudos, kits e posições:** 6 escudos trocados corrigidos (*Atlético Bucaramanga*, *Internacional de Palmira*, *Club Nacional-PY*, *Cienciano*, *Comerciantes Unidos* e *Universitario*), 53 `home_kit_recipe` sincronizados, 4 posições do *Athletic Club Bilbao* ajustadas e 3 duplicatas vazadas removidas.
- **v0.7.4 — Vazamentos, estádios, cores e árbitros:** 77 correções de vazamentos entre clubes homônimos (*Athletic Club Bilbao*, *Racing de Santander × Racing-AR*, *Atlanta United × CA Atlanta-AR*, *Atlético de Madrid × Atlético FC-CO* e outros), 18/19 fotos novas de estádios renomeados, 53/53 cores de uniforme e 13/13 árbitros legados corrigidos.
- **v0.7.3 — Auditoria estrutural completa:** varredura das 40 tabelas populadas, 46 duplicatas de jogadores removidas, 18 estádios unificados e 19 renomeados (*Arena BRB Mané Garrincha*, *Aniceto Moscoso*, *Waldemiro Wagner*, *Arena Batistão*, *Stade Pelé*, *UCD Bowl*, *Başakşehir Fatih Terim Stadium*, entre outros).
- **v0.7.2 — Deduplicação global:** 233 jogadores duplicados removidos (incluindo *Keven Schlotterbeck* no Southampton, reportado por **@pkmedeiros95**), 14 árbitros duplicados e 63 estádios órfãos repetidos.
- **v0.7.1 — Auditoria visual 100% dos estádios:** 311/320 fotos erradas substituídas por fotos reais de estádios e 9 demolidos/sem foto removidos.
- **v0.7.0 — Revisão visual e de dados legados:** 22 competições, 6 patrocinadores, 2 seleções, 75 escudos e overhaul de retratos (0 MD5 duplicados em jogadores).
- **v0.6.0–v0.6.2:** estreia do **OpenPatch Lite**, varredura extensa de faces (>75% jogadores não-filler), 251 transferências ESPN em 17 ligas e normalização de 487 nomes de clubes.
- **v0.5.0–v0.5.1:** maratona de faces (`+3.398` fotos de jogadores), correção de elencos trocados (*Marseille* / *Paris FC*) e agradecimentos a **Jadir Júnior** pelo compartilhamento da base FM27 que originou o conversor aberto.

---

## Como instalar

1. Acesse a aba **[Releases](https://github.com/arturorestes/OpenPatch/releases/latest)** e baixe **`OpenPatch-0.8.4.fsim`** *(Full)* ou **`OpenPatch-Lite-0.8.4.fsim`** *(Lite)*.
2. Abra o **FootSim**, vá em **Editor** → **Importar `.fsim`** (ou selecione a base comunitária ao criar um novo save).
3. Selecione o arquivo `.fsim` baixado e aguarde a importação automática dos gráficos.

---

## Como contribuir

O **OpenPatch** é aberto e construído junto com a comunidade! Veja [CONTRIBUTING.md](CONTRIBUTING.md) para saber como:
- Reportar duplicatas, escudos/fotos incorretas, transferências ou erros de dados abrindo uma **Issue**.
- Enviar correções via **Pull Request** nos patches SQL/JSON.
- Contribuir com atualizações de elencos, exportações CSV do **FM**, fotos de estúdio de técnicos/árbitros ou fachadas externas de estádios.

---

## Aviso de Direitos Autorais e Uso Sem Fins Lucrativos

Este projeto é uma iniciativa independente de fãs, **totalmente gratuita e sem fins lucrativos**, criada exclusivamente para uso pessoal e comunitário no jogo FootSim. Todos os nomes de clubes, competições, atletas, marcas, escudos e imagens pertencem aos seus respectivos proprietários legais. Nenhuma monetização, venda ou exploração comercial é autorizada. Caso algum detentor de direitos solicite a remoção de qualquer material, o conteúdo será retirado imediatamente.
