# OpenPatch — Regras Obrigatórias de Atualização e Compilação

Este documento define as **regras permanentes** que toda atualização do **OpenPatch** (manual, por contribuidores ou pela rotina diária automática) **DEVE** seguir antes de qualquer publicação na comunidade FootSim ou no GitHub.

---

## 1. Formato Obrigatório de Compilação do `.fsim`

Para garantir 100% de compatibilidade com o Editor do FootSim e com o validador automático do `comunidade.footsim.com.br`:

1. **Empacotador obrigatório:** usar sempre `scripts/pack_fsim_native.mjs` (ZIP nativo Node.js):
   - **`manifest.json` e `database.db`:** método **`DEFLATE` (8)**.
   - **Todas as imagens em `assets/*`:** método **`STORE` (0)**, sem flag de Data Descriptor (`flags = 0`).
   - **Proibido** gerar pacotes finais com `.NET ZipFile` quando ele gravar imagens como `DEFLATE`.
2. **Limite de tamanho do `database.db`:**
   - Executar obrigatoriamente **`VACUUM;`** ao final de toda alteração SQL (já automatizado no `scripts/apply_updates_to_db.mjs`).
   - O arquivo `out/database.db` descompactado **DEVE ficar estritamente abaixo de 50 MB** (`< 52.428.800` bytes).
3. **Nomes de arquivo e caminhos no ZIP:**
   - **0 arquivos com caracteres não-ASCII** (sem acentos, cedilha ou espaços nos caminhos internos do ZIP: regex permitida `^[a-zA-Z0-9_\-./]+$`).
   - **Nome do arquivo `.fsim` sem espaços:** padrão `OpenPatch-X.Y.Z.fsim` (ex.: `OpenPatch-0.3.0.fsim`).
4. **Regras do `manifest.json`:**
   - JSON compacto UTF-8 sem BOM.
   - `version`: **SemVer estrito `X.Y.Z`** sem sufixos (`0.3.0`, `0.4.0` — nunca `-beta` no JSON).
   - `package_id`: manter sempre o mesmo UUID fixo do projeto (`66758415-94a2-463c-b16f-9688217c8a69`).
   - `revision`: incrementar `+1` a cada release publicada (`1 → 2 → 3 → ...`).
   - `content_hash`: `sha256:<hash minúsculo exato do database.db>`.
   - `database_schema_version`: `160` (alinhado ao `PRAGMA user_version` do banco).
5. **Checklist de integridade obrigatório antes de empacotar:**
   - `PRAGMA integrity_check` = `ok`
   - `PRAGMA foreign_key_check` = `0` erros
   - **0 duplicatas** em:
     - `players` `(display_name, birth_date, club_id)`
     - `clubs` `(name, nation_id)`
     - `managers` `(display_name, nation_id)`
     - `referees` `(name, nation_id)`
   - **0 códigos brutos do Wikidata** (`^Q\d+$`, exceto nomes reais como `Q2 Stadium`)
   - **0 referências órfãs** entre `assets/<cat>/<id>.webp` e os IDs em `database.db`
   - **0 arquivos WebP corrompidos, truncados, animados ou com magic bytes inválidos** (`RIFF....WEBP`)

---

## 2. Regras de Conferência de Transferências e Nomes Reais

### Fontes confiáveis catalogadas (em ordem de prioridade)
1. **ESPN Soccer Public JSON API** (`site.api.espn.com/apis/site/v2/sports/soccer/<liga>/teams/<id>/roster`) — **HTTP 200**, sem chave, elencos ao vivo de 2026 nas principais ligas (`bra.1`, `bra.2`, `arg.1`, `eng.1`, `eng.2`, `esp.1`, `ita.1`, `ger.1`, `fra.1`, `por.1`, `ned.1`, `bel.1`, `tur.1`, `mex.1`, `usa.1`, `col.1`, `chi.1`, `uru.1`, `per.1`, `par.1`, `ecu.1`, `sau.1`).
2. **oGol / Rede ZeroZero** (`ogol.com.br/equipe/`, `/jogador/`, `/treinador/`, `/arbitro/`, `/estadio.php`) — **HTTP 200**, excelente para divisões inferiores (Série C/D, estaduais, América do Sul e Europa), com data de nascimento e gênero no HTML.
3. **Transfermarkt Open Datasets (`dcaribou/transfermarkt-datasets` R2 + `salimt/football-datasets`)** — **HTTP 200**, CSVs estruturados (`games.csv.gz`, `players.csv.gz`, `transfers.csv.gz`, `player_profiles.csv`, `team_details.csv`).
4. **REEP (`withqwerty/reep`) + EA FC 26 (`EAFC26-DataHub`) + FM23/FM24 CSV** — cruzamento de IDs externos (`key_sofascore`, `key_api_football`, `key_fotmob`, `key_uefa`, `key_besoccer`, `key_transfermarkt`).
   - *Atenção FM24 CSV:* contém newgens de save — só confiar quando `f_id` **E** `birth_date` baterem exatamente.
5. **Wikidata API / SPARQL** — usado para técnicos (`Q628099`), árbitros (`Q859528`) e estádios (`P115`), sempre resolvendo rótulos em `pt`/`es`/`en`/idioma local (nunca QID bruto).
6. **FM26 CSV (quando fornecido pela comunidade via `rhiever/fmsave`):** fonte complementar prioritária para jovens e elencos 2026.

*Fontes descartadas (HTTP 403 / bloqueadas — não usar):* `TheSportsDB` (sem chave), `WorldFootball.net`, `FootballDatabase.eu`, `SoFIFA` CDN direto.

### Critérios rígidos de validação de dados
- **Transferências:** só mover um jogador (`UPDATE players SET club_id = ...`) quando houver match único exato por **`(nome normalizado + data de nascimento exata)`** e após confirmar que o clube destino não possui duplicata `(display_name, birth_date, club_id)`.
- **Nomes reais (jogadores/técnicos/árbitros):** unicidade estrita **1-para-1**; nunca sobrescrever nomes já validados sem auditoria explícita.
- **Clubes:** nomes futebolísticos naturais e curtos (sem razões sociais longas como *Esporte Clube* / *Sociedade Esportiva*, sem parênteses `(...)` e sufixo `-UF` apenas quando fizer parte da identidade real do clube).
- **Jogadores fictícios (`quality-player-*`):** remover apenas fillers não renomeados em agentes livres ou em clubes que já tenham **20 ou mais jogadores reais**, limpando todas as 16 tabelas filhas + eventuais faces órfãs.

---

## 3. Regras de Conferência e Padrão Ouro de Faces e Gráficos

### Fontes confiáveis catalogadas para imagens
- **Faces de jogadores:** EA FC 25/24 PNG CDN (`ratings-images-prod.pulse.ea.com`), FotMob PNG CDN (`images.fotmob.com`), API-Football (`media.api-sports.io`), SofaScore (`img.sofascore.com`), UEFA Official CDN (`img.uefa.com`), BeSoccer CDN (`cdn.resfu.com`) e **oGol.com.br** (com recorte automático de estúdio).
- **Faces de técnicos e árbitros:** SofaScore (`/manager/<id>/image`), API-Football (`/coachs/`), **oGol.com.br** (`/treinador/` e `/arbitro/`).
- **Escudos de clubes:** SofaScore (`/team/<id>/image`), Transfermarkt PNG (`tmssl.akamaized.net/images/wappen/head/<id>.png`), API-Football (`/teams/`), Wikimedia/Wikipedia (somente PNG/SVG com transparência verificada).
- **Estádios:** Wikimedia Commons / Wikipedia / oGol (priorizando **fachadas externas**).

### Padrão técnico obrigatório (nunca degradar)
- **Faces (`players`, `managers`, `referees`):**
  - Dimensão: **`192×192` (proporção 1:1)**, rosto de frente do ombro para cima.
  - Fundo: **branco puro (`#FFFFFF`)**, validado automaticamente nos 4 cantos/margens superiores (`isCleanWhiteStudio`). Rejeitar automaticamente fotos de ação, estádio ou fundo colorido.
  - **Proibido** usar remoção de fundo por IA (`background-removal`) em fotos de ação/coletiva.
  - Para fotos da cintura para cima (ex.: `ogol.com.br`), aplicar recorte automático do topo (`60%` da altura, centralizado).
  - Filtro de cor de estúdio: `eq=contrast=1.05:brightness=0.01:saturation=1.08:gamma=1.01,unsharp=3:3:0.45:3:3:0.0`.
  - Compressão: `cwebp -q 75 -m 6` (~2,9 KB por face).
  - Verificação obrigatória de **gênero masculino** (quando disponível, como no `ogol.com.br`) e **remoção de placeholders repetidos** (qualquer hash MD5 repetido >= 5 vezes deve ser purgado).
- **Escudos (`clubs`, `nations`, `competitions`, `sponsors`):**
  - Dimensão máxima: **`192×192`**, `cwebp -q 78 -m 6`.
  - **Canal alfa obrigatório** (mínimo 2% de pixels transparentes — zero caixas opacas ou fotos aleatórias).
  - `nations`: usar sempre **escudos de federações/seleções**, nunca bandeiras.
- **Estádios (`stadiums`):**
  - Padrão visual: **vista aérea ou fachada externa panorâmica** (estilo aéreo diurno mostrando cobertura e entorno do estádio — evitando fotos internas de gramado/arquibancada).
  - Dimensão padronizada: **`360×240` (paisagem 3:2, crop centralizado sem distorção)**, tratamento de cor leve (`eq=contrast=1.04:saturation=1.08,unsharp=3:3:0.35:3:3:0.0`), `cwebp -q 74 -m 6` (~12–16 KB por estádio).

---

## 4. Registro e Publicação
- Toda atualização deve:
  1. Salvar patches versionados em `data/vXYZ_patches/*.json` (nunca editar `out/database.db` manualmente sem refletir no `scripts/apply_updates_to_db.mjs`).
  2. Registrar métricas antes/depois em `DAILY_LOG.md`.
  3. Atualizar `README.md`, fazer commit/push na branch `main` do GitHub (`arturorestes/OpenPatch`) e publicar o `.fsim` compilado na aba **Releases**.
