# Échantillonne CPU et mémoire d'un processus, une fois par seconde.
# Exemple : .\measure-overlay.ps1 -Seconds 120 -Label replie -Csv mesures.csv
param(
  [string]$ProcessName = "the-ridge-overlay",
  [int]$Seconds = 60,
  [string]$Label = "mesure",
  [string]$Csv = ""
)

$process = Get-Process -Name $ProcessName -ErrorAction Stop | Select-Object -First 1
$cores = [Environment]::ProcessorCount
$samples = @()
$previousCpu = $process.TotalProcessorTime.TotalMilliseconds
$previousAt = Get-Date

for ($i = 0; $i -lt $Seconds; $i++) {
  Start-Sleep -Seconds 1
  $process.Refresh()
  if ($process.HasExited) { throw "$ProcessName s'est arrêté pendant la mesure" }
  $now = Get-Date
  $cpu = $process.TotalProcessorTime.TotalMilliseconds
  $elapsed = ($now - $previousAt).TotalMilliseconds
  $samples += [pscustomobject]@{
    label        = $Label
    t            = $i + 1
    cpuPercent   = [math]::Round(100 * ($cpu - $previousCpu) / ($elapsed * $cores), 3)
    workingSetMB = [math]::Round($process.WorkingSet64 / 1MB, 2)
    privateMB    = [math]::Round($process.PrivateMemorySize64 / 1MB, 2)
    threads      = $process.Threads.Count
    handles      = $process.HandleCount
  }
  $previousCpu = $cpu
  $previousAt = $now
}

if ($Csv) { $samples | Export-Csv -Path $Csv -NoTypeInformation -Append -Encoding UTF8 }

$cpuStats = $samples | Measure-Object cpuPercent -Average -Maximum
$wsStats = $samples | Measure-Object workingSetMB -Average -Maximum
$privStats = $samples | Measure-Object privateMB -Average -Maximum
[pscustomobject]@{
  label           = $Label
  seconds         = $Seconds
  logicalCores    = $cores
  cpuAvgPercent   = [math]::Round($cpuStats.Average, 3)
  cpuMaxPercent   = [math]::Round($cpuStats.Maximum, 3)
  workingSetAvgMB = [math]::Round($wsStats.Average, 2)
  workingSetMaxMB = [math]::Round($wsStats.Maximum, 2)
  privateAvgMB    = [math]::Round($privStats.Average, 2)
  privateMaxMB    = [math]::Round($privStats.Maximum, 2)
  threads         = $samples[-1].threads
}
