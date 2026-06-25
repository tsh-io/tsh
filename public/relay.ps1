# TSH Local Terminal Relay (Windows PowerShell)
# Usage: powershell -NoProfile -c "`$env:TSH_T='token';`$env:TSH_P=8765;irm https://look.tsh.qzz.io/relay.ps1|iex"
param($Token, $Port)

if (-not $Token) { $Token = $env:TSH_T }
if (-not $Port)  { $Port  = $env:TSH_P }
if (-not $Token -or -not $Port) {
  Write-Host "Usage: TSH_T=token TSH_P=port powershell -File relay.ps1"
  exit 1
}

$Port = [int]$Port

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch {
  Write-Host "Port $Port is in use. Try another port."
  exit 1
}

Write-Host "TSH relay ready on 127.0.0.1:$Port"
Write-Host "Waiting for browser connection..."

$client = $listener.AcceptTcpClient()
$stream = $client.GetStream()
$reader = New-Object System.IO.StreamReader($stream)
$writer = New-Object System.IO.StreamWriter($stream)
$writer.AutoFlush = $true

# Read HTTP upgrade request
$request = ""
while (($line = $reader.ReadLine()) -ne "" -and $line -ne $null) {
  $request += $line + "`n"
}

# Parse WebSocket key
$key = ""
if ($request -match "Sec-WebSocket-Key:\s*(\S+)") {
  $key = $Matches[1].Trim()
}

# Parse token from URL
$tokenOk = $false
if ($request -match "GET\s+/\?token=(\S+)\s+HTTP") {
  $tokenOk = ($Matches[1] -eq $Token)
}

if (-not $tokenOk) {
  $writer.WriteLine("HTTP/1.1 403 Forbidden`r`n`r`n")
  $client.Close(); $listener.Stop()
  exit 1
}

# Compute Sec-WebSocket-Accept
Add-Type -AssemblyName System.Security
$magic = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
$sha1 = [System.Security.Cryptography.SHA1]::Create()
$acceptKey = [Convert]::ToBase64String($sha1.ComputeHash([Text.Encoding]::ASCII.GetBytes($key + $magic)))

# Send 101 upgrade response
$sw = New-Object System.IO.StreamWriter($stream)
$sw.AutoFlush = $true
$sw.WriteLine("HTTP/1.1 101 Switching Protocols")
$sw.WriteLine("Upgrade: websocket")
$sw.WriteLine("Connection: Upgrade")
$sw.WriteLine("Sec-WebSocket-Accept: $acceptKey")
$sw.WriteLine("")

Write-Host "Connected!"

# ── ANSI color helpers ──
$E = [char]0x1B
$G = $E + "[32m"; $D = $E + "[90m"; $B = $E + "[34m"
$Y = $E + "[33m"; $M = $E + "[35m"; $R = $E + "[0m"

function Prompt { return $G + "local" + $R + $D + "@cmd" + $R + $D + " " + $R + $Y + (Get-Location).Path + $R + $M + " > " + $R }

# Helper: send a WebSocket text frame
function Send-TextFrame($text) {
  $bytes = [Text.Encoding]::UTF8.GetBytes($text)
  $len = $bytes.Length
  $frame = New-Object System.Collections.Generic.List[byte]
  $frame.Add(0x81)
  if ($len -lt 126) {
    $frame.Add($len)
  } elseif ($len -lt 65536) {
    $frame.Add(126)
    $hi = [BitConverter]::GetBytes([uint16]$len)
    $frame.Add($hi[1]); $frame.Add($hi[0])
  } else {
    $frame.Add(127)
    $hi = [BitConverter]::GetBytes([uint64]$len)
    for ($i = 7; $i -ge 0; $i--) { $frame.Add($hi[$i]) }
  }
  $frame.AddRange($bytes)
  $arr = $frame.ToArray()
  try { $stream.Write($arr, 0, $arr.Length) } catch {}
}

# Clear TSH prompt and send initial CMD prompt
Send-TextFrame "`r`n" + (Prompt)

# Build input buffer
$inputBuf = ""

# Main WebSocket read loop
while ($true) {
  try {
    $b1 = $stream.ReadByte()
    if ($b1 -eq -1) { break }
    $b2 = $stream.ReadByte()
    if ($b2 -eq -1) { break }

    $opcode = $b1 -band 0x0F
    $masked = ($b2 -band 0x80) -ne 0
    $len = $b2 -band 0x7F

    if ($len -eq 126) {
      $tmp = New-Object byte[] 2
      $stream.Read($tmp, 0, 2) | Out-Null
      $len = ([uint16]$tmp[1] -shl 8) -bor $tmp[0]
    } elseif ($len -eq 127) {
      $tmp = New-Object byte[] 8
      $stream.Read($tmp, 0, 8) | Out-Null
      $len = 0
      for ($i = 0; $i -lt 8; $i++) { $len = ($len -shl 8) -bor $tmp[$i] }
      if ($len -gt 65536) { $len = 65536 }
    }

    $mask = New-Object byte[] 4
    if ($masked) { $stream.Read($mask, 0, 4) | Out-Null }

    $data = New-Object byte[] $len
    $read = 0
    while ($read -lt $len) {
      $n = $stream.Read($data, $read, $len - $read)
      if ($n -eq 0) { break }
      $read += $n
    }

    if ($masked) {
      for ($i = 0; $i -lt $len; $i++) { $data[$i] = $data[$i] -bxor $mask[$i % 4] }
    }

    if ($opcode -eq 0x08) { break }
    if ($opcode -eq 0x09) {
      $pong = [byte[]]@(0x8A, 0x80, 0, 0, 0, 0)
      try { $stream.Write($pong, 0, 6) } catch {}
      continue
    }
    if ($opcode -eq 0x01) {
      $text = [Text.Encoding]::UTF8.GetString($data, 0, $len)

      # Handle Enter (Xterm.js sends \r, not \r\n)
      if ($text -eq "`r" -or $text -eq "`r`n") {
        $cmd = $inputBuf.Trim()
        $inputBuf = ""

        Send-TextFrame "`r`n"

        if ($cmd) {
          # Handle cd / chdir (persist directory change in PowerShell)
          if ($cmd -match '^(cd|chdir)\s+(.*)' -or $cmd -eq 'cd' -or $cmd -eq 'chdir') {
            $target = if ($Matches) { $Matches[2].Trim() } else { "" }
            if ($target -eq "" -or $target -eq $null) {
              Send-TextFrame (Get-Location).Path + "`r`n"
            } else {
              try {
                Set-Location $target
              } catch {
                Send-TextFrame "The system cannot find the path specified.`r`n"
              }
            }
          }
          # Handle drive letter change (e.g. "D:" or "D:\")
          elseif ($cmd -match '^([A-Za-z]):\\?$') {
            try {
              Set-Location ($Matches[1] + ":\")
            } catch {
              Send-TextFrame "The system cannot find the drive specified.`r`n"
            }
          }
          # Run all other commands in native CMD
          else {
            try {
              $out = cmd /c $cmd 2>&1
              if ($out) {
                if ($out -is [array]) {
                  Send-TextFrame ($out -join "`r`n")
                } else {
                  Send-TextFrame $out.ToString()
                }
                Send-TextFrame "`r`n"
              }
            } catch {
              Send-TextFrame "'$cmd' is not recognized`r`n"
            }
          }
        }

        # Send prompt
        Send-TextFrame (Prompt)
      }
      # Handle Backspace
      elseif ($text -eq "`b" -or $text -eq [char]0x7F) {
        if ($inputBuf.Length -gt 0) {
          $inputBuf = $inputBuf.Substring(0, $inputBuf.Length - 1)
          Send-TextFrame "`b `b"
        }
      }
      # Handle Ctrl+C (0x03)
      elseif ($text -eq [char]3) {
        $inputBuf = ""
        Send-TextFrame "^C`r`n"
        Send-TextFrame (Prompt)
      }
      # Handle regular text (echo back for visible feedback)
      else {
        $inputBuf += $text
        Send-TextFrame $text
      }
    }
  } catch { break }
}

# Cleanup
try { $client.Close() } catch {}
try { $listener.Stop() } catch {}
Write-Host "TSH relay disconnected."