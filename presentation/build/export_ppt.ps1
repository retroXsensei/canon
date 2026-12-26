# Renders a deck through the real PowerPoint. PowerPoint is one shared instance: a mutex serialises callers,
# and it is only closed when nothing else is open in it (never closes the user's own presentations).
param([Parameter(Mandatory)][string]$Pptx, [Parameter(Mandatory)][string]$PngDir, [string]$Pdf)
New-Item -ItemType Directory -Force $PngDir | Out-Null
$m = New-Object System.Threading.Mutex($false, 'Local\DeckExport'); [void]$m.WaitOne(180000)
try {
  $app = New-Object -ComObject PowerPoint.Application
  $pres = $app.Presentations.Open($Pptx, $true, $false, $false)
  if ($Pdf) { $pres.SaveAs($Pdf, 32) }
  foreach ($s in $pres.Slides) { $s.Export((Join-Path $PngDir ('slide-{0:D2}.png' -f $s.SlideIndex)), 'PNG', 1600, 900) }
  "exported $($pres.Slides.Count) slides"
  $pres.Close()
  if ($app.Presentations.Count -eq 0) { $app.Quit() }
} finally { $m.ReleaseMutex() }
