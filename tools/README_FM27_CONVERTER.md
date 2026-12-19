# Conversor Aberto `FM27 CSV → FootSim` (OpenPatch)

Ferramenta aberta da comunidade para converter exportações em CSV do **Football Manager 2027** (base padrão ou atualizações comunitárias de janela de transferências) em patches JSON auditáveis e compatíveis com o **OpenPatch** (`UPDATE_RULES.md`).

> *Agradecimento especial a **Jadir Júnior**, que compartilhou a base completa do FM27 em CSV com a comunidade e deu a ideia deste conversor!*

## Arquivos esperados
Coloque os 3 CSVs exportados do FM27 em uma pasta (ex.: `data/ext/fm27/`):
- `jogadores.csv` (contendo `uid`, `nome`, `nome_comum`, `nascimento`, `clube_uid`, `contrato_inicio`, `contrato_fim`)
- `clubes_completo.csv` (contendo `uid`, `nome`, `nome_curto`, `estadio`, etc.)
- `nacoes.csv`

## Como rodar

### 1. Apenas nomes reais restantes + contratos atualizados (modo conservador)
```powershell
node tools/fm27_to_footsim.mjs --fm27-dir data/ext/fm27 --out data/v031_patches
```

### 2. Incluindo transferências recentes (a partir de uma data mínima de `contrato_inicio`)
```powershell
node tools/fm27_to_footsim.mjs --fm27-dir data/ext/fm27 --out data/v031_patches --apply-transfers --min-contract-start 2026-07-01
```

### 3. Aplicar no banco, validar integridade (`VACUUM` < 50 MB) e gerar o `.fsim`
```powershell
node scripts/apply_updates_to_db.mjs
node scripts/pack_fsim_native.mjs "D:\Users\artur.feijo\Documents\OpenPatch-0.3.1.fsim" "OpenPatch" "0.3.1" 4
```

## Garantias de segurança integradas
- **Match exato por `uid = f_id`** (98,4% nos jogadores, 99,8% nos clubes) + trava de ano de nascimento (`±1` ano).
- **Zero regressão de transferências:** o parâmetro `--min-contract-start` impede que uma base mais antiga reverta transferências mais recentes já sincronizadas via ESPN.
- **Zero duplicatas:** valida unicidade de `(display_name, birth_date, club_id)` antes de gerar cada patch.
