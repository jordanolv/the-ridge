# Résume un ou plusieurs CSV PresentMon (v1 : MsBetweenPresents, v2 : FrameTime).
# Exemple : .\frametime-summary.ps1 -Csv sans-overlay-1.csv, avec-overlay-1.csv
param([Parameter(Mandatory = $true)][string[]]$Csv)

function Percentile([double[]]$sorted, [double]$p) {
  $index = [math]::Ceiling($p / 100 * $sorted.Count) - 1
  return $sorted[[math]::Max(0, [math]::Min($index, $sorted.Count - 1))]
}

foreach ($file in $Csv) {
  $rows = Import-Csv $file
  $column = @('MsBetweenPresents', 'FrameTime', 'msBetweenPresents') | Where-Object { $rows[0].PSObject.Properties.Name -contains $_ } | Select-Object -First 1
  if (-not $column) { throw "$file : colonne MsBetweenPresents ou FrameTime introuvable" }
  $times = [double[]]($rows | ForEach-Object { [double]::Parse($_.$column, [Globalization.CultureInfo]::InvariantCulture) } | Where-Object { $_ -gt 0 })
  $sorted = [double[]]($times | Sort-Object)
  $avg = ($times | Measure-Object -Average).Average
  $slowest = [double[]]($times | Sort-Object -Descending | Select-Object -First ([math]::Max(1, [int]($times.Count / 100))))
  $onePercentLow = 1000 / (($slowest | Measure-Object -Average).Average)
  [pscustomobject]@{
    fichier          = Split-Path $file -Leaf
    images           = $times.Count
    fpsMoyen         = [math]::Round(1000 / $avg, 1)
    frametimeMoyenMs = [math]::Round($avg, 3)
    fps1PctLow       = [math]::Round($onePercentLow, 1)
    frametimeP99Ms   = [math]::Round((Percentile $sorted 99), 3)
    frametimeMaxMs   = [math]::Round($sorted[-1], 3)
  }
}
