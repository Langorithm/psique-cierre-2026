# Servidor local mínimo para la presentación (sólo responde en esta compu: http://localhost:8765/)
# Hace falta porque el navegador no deja procesar imágenes y videos abiertos directo desde el disco.
param([string]$Root = $PSScriptRoot, [int]$Port = 8765)
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
try { $l.Start() } catch { Write-Host "El puerto $Port ya está en uso (¿la presentación ya está abierta?)."; Start-Sleep 4; exit }
Write-Host "Presentación en http://localhost:$Port/  -  cerrá esta ventana para apagarla."
$types = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8"; ".css"="text/css"; ".mp3"="audio/mpeg";
            ".jpg"="image/jpeg"; ".png"="image/png"; ".mp4"="video/mp4" }
$rootFull = [IO.Path]::GetFullPath($Root)
while ($l.IsListening) {
  $c = $l.GetContext()
  try {
    $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
    if ($p -eq "") { $p = "index.html" }
    $f = [IO.Path]::GetFullPath((Join-Path $Root $p))
    if ($f.StartsWith($rootFull) -and (Test-Path -LiteralPath $f -PathType Leaf)) {
      $b = [IO.File]::ReadAllBytes($f)
      $ext = [IO.Path]::GetExtension($f).ToLower()
      if ($types[$ext]) { $c.Response.ContentType = $types[$ext] }
      $c.Response.Headers.Add("Cache-Control", "no-store")   # siempre la versión actual, nunca una copia vieja
      $c.Response.OutputStream.Write($b, 0, $b.Length)
    } else { $c.Response.StatusCode = 404 }
  } catch {}
  try { $c.Response.Close() } catch {}
}
