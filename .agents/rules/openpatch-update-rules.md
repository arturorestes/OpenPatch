---
description: Regras obrigatórias de atualização, compilação .fsim, transferências e gráficos do projeto OpenPatch (FootSim)
---

Sempre que trabalhar em qualquer atualização do projeto OpenPatch (`footsim-real-2026`), leia e siga estritamente `UPDATE_RULES.md` na raiz do projeto:

1. **Compilação `.fsim`:** usar obrigatoriamente `scripts/pack_fsim_native.mjs` (ZIP nativo: `STORE` método 0 para `.webp`, `DEFLATE` método 8 para `manifest.json` e `database.db`), **0 entradas não-ASCII**, SemVer estrito `X.Y.Z` (sem `-beta`), `package_id` fixo `66758415-94a2-463c-b16f-9688217c8a69` e `revision` incrementado.
2. **Banco de dados:** rodar `VACUUM;` via `scripts/apply_updates_to_db.mjs` e garantir `out/database.db < 50 MB` (`< 52.428.800` bytes), `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, **0 duplicatas** em `clubs`, `players`, `managers` e `referees`, e **0 órfãos** entre `assets/` e `database.db`.
3. **Transferências e nomes:** conferir apenas nas fontes confiáveis catalogadas (**ESPN Soccer Public JSON API**, **oGol.com.br**, **Transfermarkt R2 `dcaribou/transfermarkt-datasets`**, **REEP**, **EA FC 26**, **Wikidata**, e **FM26 CSV** quando fornecido), exigindo match exato `(nome + data de nascimento)` para transferências e unicidade 1-para-1.
4. **Faces e gráficos:** usar apenas fontes limpas catalogadas (**EA FC**, **SofaScore**, **FotMob**, **API-Football**, **UEFA**, **BeSoccer**, **oGol**), aplicando filtro rigoroso `isCleanWhiteStudio`, padronização `192×192` 1:1 fundo branco `#FFFFFF` + filtro de cor + `cwebp -q 75 -m 6`, recorte `60%` para fotos cintura-acima, zero recorte de fundo por IA, escudos 100% transparentes (`192×192` `-q 78`) e estádios `360px` `-q 72` priorizando fachadas externas.
