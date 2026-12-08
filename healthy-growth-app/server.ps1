param(
    [int]$Port = 8080,
    [int]$HttpsPort = 8443,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$mimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".mjs"  = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".ico"  = "image/x-icon"
}

function Start-FreePortListener([int]$startPort) {
    for ($p = $startPort; $p -le ($startPort + 30); $p++) {
        $cand = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $p)
        try {
            $cand.Start()
            return @{ Listener = $cand; Port = $p }
        } catch {
            try { $cand.Stop() } catch {}
        }
    }
    throw "Tidak ada port kosong mulai dari $startPort."
}

$lanIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress

$httpObj = Start-FreePortListener $Port
$httpListener = $httpObj.Listener
$Port = $httpObj.Port

# Prepare local self-signed certificate so Smartphone Camera & Mic work over Wi-Fi HTTPS!
$httpsListener = $null
$tlsCert = $null
try {
    $tlsCert = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq "CN=HealthyGrowthLocalRSA" } | Select-Object -First 1
    if (-not $tlsCert) {
        $dnsNames = @("localhost", "127.0.0.1") + @($lanIps)
        $tlsCert = New-SelfSignedCertificate -DnsName $dnsNames -Subject "CN=HealthyGrowthLocalRSA" `
            -CertStoreLocation "Cert:\CurrentUser\My" `
            -Provider "Microsoft Enhanced RSA and AES Cryptographic Provider" `
            -KeySpec KeyExchange `
            -KeyExportPolicy Exportable `
            -NotAfter (Get-Date).AddYears(2)
    }
    $httpsObj = Start-FreePortListener $HttpsPort
    $httpsListener = $httpsObj.Listener
    $HttpsPort = $httpsObj.Port
} catch {
    $httpsListener = $null
}

function Handle-HttpStream([System.IO.Stream]$stream) {
    $stream.ReadTimeout = 800
    $stream.WriteTimeout = 5000
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $requestLine = $reader.ReadLine()
    if ([string]::IsNullOrEmpty($requestLine)) { return }

    while ($true) {
        $hdr = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($hdr)) { break }
    }

    $parts = $requestLine.Split(" ")
    $rawUrl = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
    $cleanPath = ($rawUrl -split "\?")[0]
    if ($cleanPath -eq "/" -or [string]::IsNullOrEmpty($cleanPath)) {
        $cleanPath = "/index.html"
    }
    $relPath = $cleanPath.TrimStart("/").Replace("/", "\")
    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))

    if ($fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $fullPath -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        $ctype = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
        $body = [System.IO.File]::ReadAllBytes($fullPath)
        $headerStr = "HTTP/1.1 200 OK`r`nContent-Type: $ctype`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
        $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
        $stream.Write($headerBytes, 0, $headerBytes.Length)
        $stream.Write($body, 0, $body.Length)
    } else {
        $notFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
        $headerStr = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($notFound.Length)`r`nConnection: close`r`n`r`n"
        $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
        $stream.Write($headerBytes, 0, $headerBytes.Length)
        $stream.Write($notFound, 0, $notFound.Length)
    }
    $stream.Flush()
}

Clear-Host
Write-Host "=================================================================" -ForegroundColor Green
Write-Host "   HEALTHY GROWTH - 4 AI CAMERA MOBILE WEB APP SERVER AKTIF!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Green
Write-Host ""
Write-Host "1. Buka di Laptop ini (Kamera & Mic langsung jalan):" -ForegroundColor Cyan
Write-Host "   http://localhost:$Port" -ForegroundColor White
Write-Host ""
Write-Host "2. Buka di HP (Wi-Fi / Hotspot sama - WAJIB pakai link HTTPS di bawah agar Kamera HP diizinkan browser):" -ForegroundColor Cyan
if ($lanIps -and $httpsListener) {
    foreach ($ip in $lanIps) {
        Write-Host "   https://${ip}:$HttpsPort" -ForegroundColor Yellow
    }
    Write-Host "   (Catatan di HP: saat muncul peringatan sertifikat lokal, klik 'Advanced / Lanjutan' -> 'Proceed / Lanjutkan')" -ForegroundColor DarkYellow
} elseif ($lanIps) {
    foreach ($ip in $lanIps) {
        Write-Host "   http://${ip}:$Port" -ForegroundColor Yellow
    }
} else {
    Write-Host "   (Hubungkan laptop ke Wi-Fi / Hotspot HP lalu jalankan ulang)" -ForegroundColor Yellow
}
Write-Host ""
Write-Host "Biarkan jendela ini tetap terbuka selama aplikasi digunakan." -ForegroundColor Gray
Write-Host "Tekan Ctrl + C untuk menghentikan server." -ForegroundColor Gray
Write-Host "=================================================================" -ForegroundColor Green

if (-not $NoBrowser) {
    Start-Process "http://localhost:$Port"
}

try {
    while ($true) {
        $didWork = $false

        if ($httpListener.Pending()) {
            $didWork = $true
            $client = $httpListener.AcceptTcpClient()
            try {
                Handle-HttpStream ($client.GetStream())
            } catch {} finally {
                $client.Close()
            }
        }

        if ($null -ne $httpsListener -and $httpsListener.Pending()) {
            $didWork = $true
            $client = $httpsListener.AcceptTcpClient()
            try {
                $ssl = New-Object System.Net.Security.SslStream($client.GetStream(), $false)
                $ssl.AuthenticateAsServer($tlsCert, $false, [System.Security.Authentication.SslProtocols]::Tls12, $false)
                Handle-HttpStream $ssl
                $ssl.Close()
            } catch {} finally {
                $client.Close()
            }
        }

        if (-not $didWork) {
            Start-Sleep -Milliseconds 15
        }
    }
} finally {
    $httpListener.Stop()
    if ($null -ne $httpsListener) { $httpsListener.Stop() }
}
