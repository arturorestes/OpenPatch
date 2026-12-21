# OpenPatch — Diário de Evolução Contínua

## 2026-12-17 — Baseline v0.1 Beta (Teste da Rotina Diária)
- **Pacote atual:** `D:\Users\artur.feijo\Documents\OpenPatch v0.1 Beta.fsim` (242,62 MB)
- **Integridade do banco:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, 0 duplicatas em `clubs`, `players`, `managers` e `referees`.
- **Cobertura de nomes reais:**
  - Clubes: 1.352 / 1.353 (99,9%)
  - Estádios: 1.352 / 1.352 (100%)
  - Patrocinadores: 142 / 142 (100%)
  - Competições: 105 / 105 (100%)
  - Jogadores: 39.541 / 47.091
  - Técnicos: 1.156 / 1.491
  - Árbitros: 817 / 1.756
- **Cobertura de gráficos (.webp leves padronizados):**
  - Escudos de clubes transparentes: 1.324 / 1.353 (97,9% — faltam 29)
  - Estádios (400px): 1.280 / 1.352 (94,7%)
  - Seleções/Federações: 204 / 204 (100%)
  - Patrocinadores: 142 / 142 (100%)
  - Competições: 105 / 105 (100%)
  - Faces de jogadores (estúdio 256x256 fundo branco): 25.787
  - Faces de técnicos (estúdio 256x256 fundo branco): 629
  - Faces de árbitros (estúdio 256x256 fundo branco): 331
- **Próximo foco (Prioridade A):** Buscar escudos transparentes oficiais para os 29 clubes ainda sem escudo (ex.: Aalesund, Barcelona de Ilhéus, Universitario de Vinto, ABB, Hekari United, SC St. Tönis, Sportivo Belgrano, Vitória das Tabocas, Serra Macaense, etc.).

## 2026-12-18 — Auditoria de Qualidade de Nomes (Prioridade E)
- **Bloqueio de rede no ambiente:** A execução fora da sandbox (`BypassSandbox: true`) para `node scripts/fetch_missing_29_crests.mjs` foi negada pela política de permissão e a sandbox não possui acesso à rede, impossibilitando downloads externos (Prioridades A, B online, C e D). Foi preparado o script `scripts/fetch_missing_29_crests.mjs` com os 29 alvos verificados e executado o bloco offline **Prioridade E** (auditoria e correção de anomalias de nomes).
- **Correções aplicadas (`data/v096_patches/priority_e_audit_patch.json` via `scripts/apply_updates_to_db.mjs`):**
  - **13 clubes corrigidos:**
    - `granada-sc-ec`: `"Bolivia national football team"` → `"Gualaceo S.C."` (escudo e elenco já eram do Gualaceo S.C.).
    - `papeete-rouge-pf`: `"2025 OFC Women's Champions League"` → `"Tahiti United"` (técnico Samuel Garcia e elenco; escudo atual marcado para troca na Prioridade A).
    - `deportivo-ronda-zarco-ve`: `'Deportivo Anzoátegui Sport Club "B'` → `'Deportivo Anzoátegui B'` (aspa não fechada).
    - Limpeza de prefixo/nome longo: `deportivo-laguna-ve` → `"Deportivo Lara"`, `morada-de-gravata-ve` → `"Mineros de Guayana"`, `currais-novos-alvinegro-br` → `"Potyguar Seridoense"`.
    - Correção dos 7 clubes ainda sem escudo em `assets/clubs/` (zero risco de dessincronização com escudo): `campina-grande-nacional-br` → `"Campinense"`, `atletico-nossa-senhora-da-gloria-br` → `"Atlético Gloriense"`, `nacional-de-vila-velha-br` → `"Capixaba"`, `tricolor-do-planalto-br` → `"Passo Fundo"`, `tricolor-de-neropolis-br` → `"Centro Oeste"`, `verde-del-valle-hn` → `"C.D. Marathón"`, `vila-palm-vu` → `"Vanuatu United"`.
  - **14 estádios corrigidos:** `dourado-stadium-uy` (`"harwood 6417"` → `"Estadio Jardines del Hipódromo"`), `horizonte-stadium-cl` (`"club real pollin estadio"` → `"Estadio Huachipato-CAP Acero"`), `wurzburg-stadion-de` → `"Flyeralarm Arena"`, e 11 estádios com cidade/clube trocados (`Estádio Jonas Duarte`, `Estádio Genervino da Fonseca`, `Arena Vera Cruz`, `Estádio do Pinhão`, `Estádio Juca Sampaio`, `Estádio Coaracy da Mata Fonseca`, `Estadio Ester Roa Rebolledo`, `Estadio Nacional Chelato Uclés`, `Estadio Ciudad de los Deportes`, `Estadio Héroes de San Ramón`, `Estadio Agustín Tovar`).
  - **4 jogadores corrigidos** (aspas não fechadas em apelidos): `João Guilherme Gadu`, `Ryan Negueba`, `Gustavo Guru`, `Gustavo Tapioca`.
- **Auditoria para próxima execução com rede (pares clube+escudo a trocar juntos):**
  - `alvinegro-de-natal-br` (América-RN), `esporte-clube-arapiraca-br` (CSA), `atletico-arapiraca-br` (ASA), `rio-branco-nacional-br` (Vasco-AC), `palmeira-dos-indios-nacional-br` (CSE), `atletico-aracaju-br` (Falcon FC), `esporte-clube-rio-de-janeiro-br` (Madureira), `atletico-rio-de-janeiro-br` (America-RJ), `associacao-brasilia-br` (Capital-DF), `dorado-laguna-cl` (Deportes Limache), `azul-del-sur-hn` (C.D. Motagua), `cd-real-terraalta-bo` (Real Tomayapo), `belmiro-sc-ve` (Angostura F.C.), `yufalujo-fc-ve` (Yaracuyanos F.C.), além do escudo transparente de `papeete-rouge-pf` (Tahiti United).
- **Métricas antes → depois:**
  - **Pacote atualizado:** `D:\Users\artur.feijo\Documents\OpenPatch v0.1 Beta.fsim` (125,81 MB | `sha256:cd775257e6fdb200e5bd15623f252494b67d9f2a0ef8791479b88beaf9fd3e71`)
  - **Integridade do banco:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, 0 duplicatas em `clubs`, `managers`, `referees` e `players` (mesmo clube), 0 códigos `Q...` indevidos (`Q2 Stadium` é o nome real do estádio do Austin FC).
  - **Nomes reais:** Clubes `1.352 / 1.353` → `1.353 / 1.353` (1.351 renomeados + 2 já reais no `base.db`), Estádios `1.352 / 1.352`, Jogadores `39.541 / 47.091` (4 aspas corrigidas), Técnicos `1.156 / 1.491`, Árbitros `817 / 1.756`.
  - **Assets no `.fsim`:** `clubs: 1324`, `stadiums: 1280`, `nations: 204`, `sponsors: 138`, `competitions: 105`, `players: 25923`, `managers: 629`, `referees: 331`.
- **Próximo foco (Prioridade A):** Executar `node scripts/fetch_missing_29_crests.mjs` com acesso de rede para completar os 29 escudos transparentes faltantes em `assets/clubs/` e corrigir os pares clube+escudo listados acima.

## 2026-12-18 (Parte 2) — Escudos Transparentes Faltantes (Prioridade A)
- **Execução:** `node scripts/fetch_missing_29_crests.mjs` executado localmente pelo usuário + validação automática de transparência (`Bad: 0`, `opaqueCorners: 0`, `floodFilled: null` em todos os 23 baixados da Wikimedia/Wikipedia + cópia do escudo validado do Monagas S.C. para `miramar-sc-b-ve`).
- **Escudos adicionados (+24):** `Aalesund`, `Barcelona de Ilhéus`, `Universitario de Vinto`, `Hekari United`, `SC St. Tönis`, `Club Sportivo Belgrano`, `Rincón Sports Club`, `JC Futebol Clube`, `Genus de Porto Velho`, `Rio Negro-RR`, `Serra Macaense`, `Quinho`, `Sociedade Desportiva Serra`, `Campinense`, `Atlético Gloriense`, `Centro Oeste`, `Corinthians de Bataguassu`, `Passo Fundo`, `Shenyang Shenbei F.C.`, `Ibarra` (San Antonio FC), `Paraguarí Atlético Club`, `Monagas S.C. B`, `C.D. Marathón` e `Vanuatu United`.
- **Métricas antes → depois:**
  - **Escudos de clubes transparentes:** `1.324 / 1.353` (97,9%) → **`1.348 / 1.353` (99,6% — faltam apenas 5)**
  - **Restam apenas 5 clubes sem escudo:** `ABB` (`arboleda-de-boquero-belmiro-bo`), `Forte Rio Bananal` (`castelo-popular-br`), `Capixaba` (`nacional-de-vila-velha-br`), `Cori-Sabbá` (`popular-de-floriano-br`) e `Vitória das Tabocas` (`vitoria-de-santo-antao-metropolitano-br`).
  - **Pacote atualizado:** `D:\Users\artur.feijo\Documents\OpenPatch v0.1 Beta.fsim` (126,11 MB | `clubs: 1348`, `stadiums: 1280`, `nations: 204`, `sponsors: 138`, `competitions: 105`, `players: 25923`, `managers: 629`, `referees: 331` | `sha256:cd775257e6fdb200e5bd15623f252494b67d9f2a0ef8791479b88beaf9fd3e71`).
- **Próximo foco (Prioridade A → B):** Fechar os últimos 5 escudos transparentes (e os pares clube+escudo listados acima) e avançar na Prioridade B (nomes reais faltantes de técnicos e árbitros).

## 2026-12-18 (Parte 3) — 100% dos Escudos Transparentes de Clubes Concluídos!
- **Escudos finais adicionados (+5 via `D:\Users\artur.feijo\Downloads\faltantes` → `scripts/import_final_5_crests.mjs`):**
  - `popular-de-floriano-br` (`Cori-Sabbá`) — 14,1 KB, transparência verificada.
  - `vitoria-de-santo-antao-metropolitano-br` (`Vitória das Tabocas`) — 10,4 KB, transparência verificada.
  - `castelo-popular-br` (`Forte Rio Bananal`) — 14,7 KB, transparência verificada.
  - `nacional-de-vila-velha-br` (`Capixaba`) — 14,5 KB, transparência verificada.
  - `arboleda-de-boquero-belmiro-bo` (`ABB`) — 24,6 KB, escudo de topo reto com fundo inferior transparente verificado visualmente e via canal alfa.
- **Métricas antes → depois:**
  - **Escudos de clubes transparentes:** `1.348 / 1.353` (99,6%) → **`1.353 / 1.353` (100% — 0 faltantes!)**
  - **Pacote atualizado:** `D:\Users\artur.feijo\Documents\OpenPatch v0.1 Beta.fsim` (126,19 MB | `clubs: 1353`, `stadiums: 1280`, `nations: 204`, `sponsors: 138`, `competitions: 105`, `players: 25923`, `managers: 629`, `referees: 331` | `sha256:cd775257e6fdb200e5bd15623f252494b67d9f2a0ef8791479b88beaf9fd3e71`).
- **Próximo foco (Prioridade B):** Ampliar nomes reais faltantes de técnicos (restam 335) e árbitros (restam 939) via Wikidata/Transfermarkt/REEP com unicidade estrita 1-para-1 (e, opcionalmente, corrigir em conjunto os pares clube+escudo listados na auditoria).


## 2026-12-18 (Parte 4) — OpenPatch v0.3 Beta (604 Transferências 2026 + Limpeza de Fillers + 47 Árbitros + 14 Clubes/Escudos)
- **Transferências ao vivo 2026 (ESPN Soccer Public JSON API):** **604 transferências** aplicadas em 208 clubes de 12 ligas (`bra.1`, `bra.2`, `arg.1`, `eng.1`, `esp.1`, `ita.1`, `ger.1`, `fra.1`, `por.1`, `ned.1`, `tur.1`, `usa.1`), validadas por `(nome + data de nascimento)` exatos.
- **Limpeza de jogadores fictícios (`quality-player-*`):** **3.839** jogadores fictícios removidos com segurança (clubes que já tinham 20+ jogadores reais + agentes livres), eliminando jogadores aleatórios de todos os clubes grandes e reduzindo `database.db` para **47,09 MB** (`49.377.280` bytes — bem abaixo do limite de 50 MB do validador da comunidade).
- **Clubes + Escudos transparentes:** 14 clubes corrigidos e 13 escudos transparentes atualizados (`América-RN`, `CSA`, `ASA`, `Vasco-AC`, `CSE`, `Falcon`, `Madureira`, `America-RJ`, `Capital-DF`, `Deportes Limache`, `Motagua`, `Real Tomayapo`, `Angostura`, `Yaracuyanos`).
- **Árbitros (Transfermarkt R2 `games.csv.gz`):** **+47 novos árbitros reais** (agora **864** reais, incluindo Felix Zwayer, Guillermo Cuadra Fernández, Mateu Lahoz, Bastien Dechepy, etc.).
- **Faces UEFA/BeSoccer:** verificado que 3.493/3.501 jogadores com IDs UEFA/BeSoccer no REEP já tinham face de estúdio; +1 face UEFA adicionada (`25.922` faces limpas após remoção de 2 órfãs de fillers).
- **Integridade:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, 0 duplicatas em todas as tabelas, `VACUUM;` permanente no `apply_updates_to_db.mjs`.

## 2026-12-19 — OpenPatch v0.3.1 (Bloco B: Faces Limpas de Estúdio — Jogadores e Técnicos)
- **Melhorias no `scripts/fetch_ogol_faces.mjs`:**
  - Adicionado cache persistente `data/ogol_tried.json` para não reconsultar alvos já verificados em execuções futuras.
  - Adicionada validação estrita do nome na página (`<h1>`/`<title>`) e extração direta de `/img/treinadores/` (já que páginas `/treinador/` no oGol usam `og:image` padrão).
  - Ajustado recorte `crop=0.64` apenas para retratos cintura-acima (`/img/*/new/` ou `h > w * 1.15`), evitando corte de queixo em fotos 1:1 já fechadas (removido 1 caso de corte fechado `bartolome-fuente-ar.webp`).
- **Faces adicionadas e validadas (`192×192`, `#FFFFFF`, `cwebp -q 75 -m 6`):**
  - **Técnicos (+36):** +18 via `ogol.com.br` (`6` + `12` em dois lotes de 527 alvos) e +18 via chaves REEP (`FotMob` / `API-Football` / `SofaScore`, incluindo `Erik ten Hag`, `Igor Tudor`, `Domenico Tedesco`, `Fernando Diniz`, `Leonardo Jardim`, `Martín Anselmi`, `Ole Werner`, `Pierre Sage`, `Carlos Cuesta`, etc.).
  - **Jogadores (+41 líquidos):** +4 líquidos via `ogol.com.br` (lote de 500 alvos) e +37 líquidos via chaves REEP (`FotMob` / `API-Football` / `SofaScore`, após purgar 25 placeholders cinza repetidos do FotMob detectados por MD5 `71fcf92ea8462e3bfa4f672819269e55`).
- **Métricas antes → depois:**
  - **Faces de jogadores (estúdio 192×192):** `25.922` → **`25.963`** (`+41`, `0` órfãs, `0` placeholders MD5 >= 5).
  - **Faces de técnicos (estúdio 192×192):** `629` → **`665`** (`+36`, `0` órfãs, `0` placeholders MD5 >= 5).
  - **Faces de árbitros (estúdio 192×192):** `331` (mantido).
  - **Banco de dados (`out/database.db`):** `49.377.280` bytes (`47,09 MB` < 50 MB), `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `0` duplicatas em `clubs`, `players`, `managers` e `referees`, `0` códigos `Q...` indevidos, `0` WebP corrompidos/truncados/animados.
  - **Pacote gerado (`pack_fsim_native.mjs`):** `D:\Users\artur.feijo\Documents\OpenPatch-0.3.1.fsim` (`125,03 MB` | `version: 0.3.1`, `revision: 4` | `30.043` entradas | `sha256:c2faac068616decea119cc5e0cff73777cf1a9f61364dbca58d844d208e93e10`).
- **Próximo foco (Bloco A / D):** Conferir transferências 2026 nas ligas restantes da ESPN (`bel.1`, `mex.1`, `col.1`, `chi.1`, `uru.1`) ou fechar os 70 estádios sem foto + substituir lote de ~30 fotos internas por vistas aéreas/fachadas externas (`360×240`).


## 2026-12-19 (Parte 2) — OpenPatch v0.4.0 Beta (+989 Jovens Promessas do FM27 + Conversor Aberto FM27 -> FootSim)
- **Conversor aberto (`tools/fm27_to_footsim.mjs` + `tools/fm27_add_youngsters.mjs`):** construído a partir da base FM27 CSV compartilhada por **Jadir Júnior** (`521.500` jogadores, `100.432` clubes).
- **Novos jovens promessas inseridos (`data/v040_patches/fm27_youngsters_insert.json`):** **+989 jovens reais (2006–2010)** distribuídos em **351 clubes** (incluindo **198 jovens brasileiros**, além de wonderkids como Max Dowman, Reggie Walsh, Dastan Satpayev, Jayden Danns, Harry Gray, Jeremy Monga, Divine Mukasa, Cavan Sullivan, Toni Fernández, Eduardo Pape, etc.), com atributos, CA e `projection_peak` calibrados para a escala 0–100 do FootSim e dupla proteção anti-duplicata.
- **Métricas finais v0.4.0:** `total_players = 44.241`, `database.db = 47,82 MB` (`50.139.136` bytes < 50 MB), `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `0` duplicatas em `clubs`, `players`, `managers` e `referees`, `OpenPatch-0.4.0.fsim` (`version: 0.4.0`, `revision: 5`).

## 2026-12-20 — OpenPatch v0.4.1 (Bloco C: +78 Técnicos e +85 Árbitros Reais)
- **Script reproduzível:** `scripts/bloco_c_officials_v041.mjs` gerando `data/v041_patches/managers_v041_patch.json` e `data/v041_patches/referees_v041_patch.json` (integrados no `scripts/apply_updates_to_db.mjs`).
- **Técnicos adicionados (+78):**
  - `+56` via **Transfermarkt R2 (`tm_games.csv.gz`, partidas >= 2025-10-01)** com trava estrita de país (`COMP_TO_NAT`) e clube único (`Rapid Vienna -> Johannes Hoff Thorup`, `Club Brugge -> Ivan Leko`, `RSC Anderlecht -> Jérémy Taravel`, `Ajax -> Óscar García`, `VfL Bochum -> Uwe Rösler`, `Al-Ittihad -> Sérgio Conceição`, `Al-Nassr -> Jorge Jesus`, `Trabzonspor -> Fatih Tekke`, `Shakhtar Donetsk -> Arda Turan`, `Atlanta United -> Tata Martino`, etc.).
  - `+22` via **Wikidata `P286` com data de início verificada (`pq:P580 >= 2024-01-01`, gênero masculino e sem data de término)**: `Al-Hilal -> Simone Inzaghi`, `Al-Qadsiah -> Brendan Rodgers`, `NEOM SC -> Christophe Galtier`, `Red Bull Salzburg -> Danny Röhl`, `AC Sparta Prague -> Ronny Deila`, `Royal Antwerp -> Marvin Compper`, `AIK -> Mikkjal Thomassen`, `Malmö FF -> Gaute Helstrup`, `St. Louis CITY SC -> Yoann Damet`, etc.
- **Árbitros adicionados (+85):**
  - `+47` via **Transfermarkt R2 (`tm_games.csv.gz`, >= 2016-01-01)** expandindo para todas as copas e ligas nacionais (`BRA1`, `ARG1`, `COL1`, `FAC`, `CDR`, `DFB`, `CIT`, `NLP`, `MLS1`, `AUS1`, `NO1`, `PL1`, `RO1`, `SA1`, `SE1`, `UKRP`, etc.) com unicidade estrita 1-para-1 `(iniciais + país)`: `Pablo Dóvalo`, `Andrés Merlos`, `Ariel Penel`, `Alex Gomes Stefano`, `Andrés Rojas`, `Michael Bacher`, `Lars Erbst`, `Stéphane Lannoy`, `Chris Penso`, `Fotis Bazakos`, `Drew Fischer`, etc.
  - `+38` via **Wikidata SPARQL (`Q859528`, gênero masculino `Q6581097`, nascimento `>= 1966`)** após auditoria manual removendo quaisquer casos ambíguos/femininos: `Diego Abal`, `Gustavo Rossi`, `Jérôme Efong Nzolo`, `Gery Vargas`, `Marcelo van Gasse`, `Roberto Braatz`, `Bruno Boschilia`, `Leonardo Gaciba`, `Rodrigo Figueiredo`, `Imer Machado`, `Domagoj Vučkov`, `Angelo Cervellera`, `Tomasz Musiał`, `Nick Walsh`, etc.
- **Métricas antes → depois:**
  - **Técnicos reais:** `1.156 / 1.491` (77,5%) → **`1.234 / 1.491` (82,8% | +78)**
  - **Árbitros reais:** `864 / 1.756` (49,2%) → **`949 / 1.756` (54,0% | +85)**
  - **Banco de dados (`out/database.db`):** `50.946.048` bytes (`48,59 MB` < 50 MB), `45.203` jogadores, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `0` duplicatas em `clubs`, `players`, `managers` e `referees`, `0` códigos `Q...` indevidos, `0` WebP corrompidos/truncados/animados.
  - **Pacote gerado (`pack_fsim_native.mjs`):** `D:\Users\artur.feijo\Documents\OpenPatch-0.4.1.fsim` (`130,62 MB` | `version: 0.4.1`, `revision: 6` | `31.469` entradas | `sha256:02714293910b294b4d4d980432e95984c30a738c904b2612b5cc288ef783cfd1`).
- **Próximo foco (Bloco D / B):** Fechar os 4 últimos estádios sem foto (`1.348 → 1.352`) + substituir lote de ~30 fotos internas por vistas aéreas/fachadas externas (`360×240`) ou buscar faces de estúdio dos novos técnicos/árbitros no `ogol.com.br` / `SofaScore` / `FotMob`.

---

## 2026-12-21 — OpenPatch v0.4.2 (Bloco D: Estádios Aéreos/Fachadas + Correção de Imagens Incorretas)
- **Bloco executado:** Bloco D — Fechamento de estádio sem foto (`Estadio Dr. Osvaldo Baletto`), inspeção visual das top 75 arenas não-aéreas, correção urgente de 5 imagens não-estádio e upgrade de 20 arenas principais para vistas aéreas/fachadas externas (`360×240`, `cwebp -q 74 -m 6`).
- **O que foi feito:**
  - Adicionado **1 estádio faltante** via oGol: `Estadio Dr. Osvaldo Baletto` (`arena-federal-de-buenos-aires-ar`). Os últimos 3 menores (`Estadio Camurí Chico`, `Estadio Umberto Laurano`, `Ferdi Neita Sports Complex`) não possuem foto pública em `Wikipedia`/`Commons`/`oGol`/`Transfermarkt`.
  - Corrigidas **5 imagens erradas** detectadas na inspeção visual das planilhas de contato: `noreno-pitanga-stadium-bo` (Estadio Víctor Agustín Ugarte — era retrato de jogador), `estadio-areias-palmital-pt` (Estádio Aurélio Pereira — era logotipo da Liga Portugal 2, substituído por vista aérea da Academia Cristiano Ronaldo), `caldeirao-municipal-de-salvador-br` (Estádio de Pituaçu — era litoral do Farol da Barra), `deportivo-miramar-stadium-ar` (Nuevo Francisco Urbano — era escudo `C.D.M.`) e `club-independiente-stadium-bo` (Estadio Olímpico Patria — era escudo `IP`, substituído por vista aérea noturna).
  - Atualizados **20 estádios principais** de fotos internas para fachadas externas / vistas aéreas no padrão `360×240`: *Riyadh Air Metropolitano*, *Arena MRV*, *Allianz Riviera*, *Brøndby Stadium*, *Stadio Luigi Ferraris*, *Stadio Renzo Barbera*, *Max-Morlock-Stadion*, *Estadio de la Cerámica*, *Estadio Metropolitano Roberto Meléndez*, *Estadio Tomás Adolfo Ducó*, *RCDE Stadium*, *Montilivi Stadium*, *Nemesio Díez Stadium*, *Gran Canaria Stadium*, *Mapei Stadium*, *Estadio José Amalfitani* (×2), *Rajko Mitić Stadium*, *Stadion Miejski Raków Częstochowa* e *St Andrew's*, além de confirmar visualmente outras arenas já externas/aéreas do Top 75 (`410 → 454` registradas em `data/stadiums_aerial_done.json`).
- **Métricas antes → depois:**
  - **Estádios com foto (`assets/stadiums`):** `1.348 / 1.352` → **`1.349 / 1.352` (99,8% | +1 novo, +25 substituídos = 26 atualizados)**
  - **Estádios catalogados como aéreos/fachadas (`stadiums_aerial_done.json`):** `410` → **`454` (+44)**
  - **Banco de dados (`out/database.db`):** `50.946.048` bytes (`48,59 MB` < 50 MB), `45.203` jogadores, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `0` duplicatas em `clubs`, `players`, `managers` e `referees`, `0` códigos `Q...` indevidos, `0` órfãos, `0` WebP corrompidos/truncados/animados.
  - **Pacote gerado (`pack_fsim_native.mjs`):** `D:\Users\artur.feijo\Documents\OpenPatch-0.4.2.fsim` (`130,60 MB` | `version: 0.4.2`, `revision: 7` | `31.470` entradas | `db_sha256:02714293910b294b4d4d980432e95984c30a738c904b2612b5cc288ef783cfd1` | `pkg_sha256:C693AC8E8AC7F56663F7693C6D8C9921852045D0A28FEA969FD5D17BA2C81582`).
- **Próximo foco (Bloco A ou Bloco E):** Conferir novas transferências 2026 nas 17 ligas da ESPN Soccer Public JSON API (incluindo `bel.1`, `mex.1`, `col.1`, `chi.1`, `uru.1`) com match exato `nome + DOB`, ou auditar no Bloco E pares suspeitos de nome/cidade em estádios detectados hoje (ex.: `uposatodefi-de-dorado-stadium-pe`, `caldeirao-nacional-de-brasilia-br`, `buenavista-sc-granada-stadium-ec`).

---

## 2026-12-21 (Parte 2) — OpenPatch v0.5.0 (100% Estádios + Saneamento Completo Pré-v1.0)
- **3 estádios finais importados** de `H:\Downloads\Faltantes\Estádios` no padrão `360×240` WebP (`cwebp -q 74 -m 6`): *Estadio Camurí Chico*, *Estadio Umberto Laurano* e *Ferdi Neita Sports Complex* → **`1.352 / 1.352` estádios (100%!)**.
- **Correção crítica de elencos trocados (`fm27_full_v040_sync.mjs`):**
  - `Olympique de Marseille` (`marseille-phoceenne-fr`): restaurado de `4 jogadores (0 GK)` para **`28 jogadores (2 GKs)`** (estavam despejados em `populaire-aubagne-fr`, 3ª divisão).
  - `Paris FC` (`paris-metropole-fr`): restaurado de `8 jogadores (1 GK)` para **`29 jogadores (3 GKs)`** (estavam despejados em `paris-populaire-fr`, 3ª divisão).
- **Integridade de elencos jogáveis (`100%`):** restaurados goleiros oficiais para `Cerro Largo`, `Crawley Town`, `Brasiliense` e `Deportivo La Guaira` + 3 GKs extras → **`0` clubes `< 15` jogadores** (era `1`) e **`0` clubes com `0` GKs** (era `5`).
- **Saneamento de duplicatas e fillers:** `245` linhas duplicadas `(lower(display_name), birth_date)` removidas com apoio do FM27 (`239 → 0`) + `197` fillers `quality-player-*` removidos com segurança (`2.969 → 2.770`).
- **Técnicos de alta reputação (+11):** `Sergen Yalçın` (Beşiktaş), `Daniel Morón` (Colo-Colo), `Daniel Garnero` (Universidad Católica), `Fernando Gago` (Universidad de Chile), `Alejandro Restrepo` (Bolívar), `Pablo Guede` (Alianza Lima), `Vitamina Sánchez` (Olimpia), `Eduardo Villegas` (The Strongest), `Álvaro Recoba` (Deportivo Táchira), `Sandro Wagner` (Hannover 96) e `Stephen Robinson` (Aberdeen) → **`1.245 / 1.491` técnicos reais (83,5%)**.
- **Métricas finais v0.5.0:** `database.db = 48,27 MB` (folga de `1,73 MB`), `integrity_check = ok`, `fk_check = 0`, `players_total = 44.768`, `players_dup_name_dob = 0`, `clubs_lt_15 = 0`, `clubs_0_gk = 0`, `OpenPatch-0.5.0.fsim = 130,57 MB` (`31.473` entradas | `clubs: 1353`, `stadiums: 1352`, `nations: 204`, `competitions: 105`, `sponsors: 138`, `players: 27323`, `managers: 665`, `referees: 331` | `sha256:047f300960d03466d276d46d0bd3fe76b0d0112d2291cdcd0c5681e67501a5d6`).
- **Pacote mantido local** (aguardando aprovação do usuário para publicar no GitHub).
