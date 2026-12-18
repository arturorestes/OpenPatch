param(
  [string]$OutFsim = "D:\Users\artur.feijo\Documents\OpenPatch-1.0.1.fsim",
  [string]$DisplayName = "OpenPatch",
  [string]$Version = "1.0.1",
  [int]$Revision = 2,
  [string]$AssetCategories = "clubs,competitions,sponsors,nations,stadiums,players,managers,referees"
)

$ErrorActionPreference = "Stop"
$root = "C:\Users\artur.feijo\.gemini\antigravity\scratch\footsim-real-2026"
$dbPath = "$root\out\database.db"

$hash = (Get-FileHash $dbPath -Algorithm SHA256).Hash.ToLower()
$pkgId = [guid]::NewGuid().ToString()
$nowIso = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffffff+00:00")

$manifest = [ordered]@{
  kind = "database"
  fsim_envelope_version = 4
  display_name = $DisplayName
  version = $Version
  database_schema_version = 160
  content_hash = "sha256:$hash"
  package_id = $pkgId
  revision = $Revision
  for_package = $null
  author = "arturorestes"
  description = "OpenPatch - Projeto aberto da comunidade com base de dados real atualizada e graficos leves padronizados em WebP"
  base_database_id = "official"
  base_database_version = "1.5.32"
  base_content_hash = "sha256:21bbb748f39eb9b6bbcd2353735df8f583cd5ee022cf829acbdb3802046de708"
  source_attribution = [ordered]@{
    originalName = "FootSim Official"
    originalVersion = "1.5.32"
    originalAuthor = $null
    originalPackageId = $null
    sourceKind = "duplicated_official"
    recordedAt = $nowIso
  }
}

$manifestPath = "$root\out\manifest.json"
$manifestJson = $manifest | ConvertTo-Json -Depth 5 -Compress
[System.IO.File]::WriteAllText($manifestPath, $manifestJson, (New-Object System.Text.UTF8Encoding $false))

if (Test-Path $OutFsim) { Remove-Item $OutFsim -Force }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($OutFsim, [System.IO.Compression.ZipArchiveMode]::Create)
$counts = @{}
try {
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $manifestPath, "manifest.json", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $dbPath, "database.db", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null

  foreach ($cat in ($AssetCategories -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })) {
    $srcFolder = if ($cat -eq "nations") { "nations_crests" } elseif ($cat -eq "players") { "players_ea" } elseif ($cat -eq "managers") { "managers_studio" } elseif ($cat -eq "referees") { "referees_studio" } else { $cat }
    $dir = "$root\assets\$srcFolder"
    $c = 0
    if (Test-Path $dir) {
      $files = Get-ChildItem -Path $dir -Filter "*.webp" -File
      foreach ($f in $files) {
        if ($f.Name -match '[^a-zA-Z0-9_\-.]') { continue }
        $entryName = "assets/$cat/$($f.Name)"
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $entryName, [System.IO.Compression.CompressionLevel]::NoCompression) | Out-Null
        $c++
      }
    }
    $counts[$cat] = $c
  }
} finally {
  $zip.Dispose()
}

$sizeMb = [math]::Round((Get-Item $OutFsim).Length / 1MB, 2)
$summary = ($counts.GetEnumerator() | ForEach-Object { "$($_.Key): $($_.Value)" }) -join ", "
Write-Output "Created: $OutFsim ($sizeMb MB | $summary | hash: sha256:$hash)"
