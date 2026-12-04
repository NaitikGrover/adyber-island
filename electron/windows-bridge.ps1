$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

$asStreamMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethod(
    'AsStreamForRead',
    [Type[]]@([Windows.Storage.Streams.IInputStream])
)

function Await-WinRT($op, $resultType) {
    if ($null -eq $op) { return $null }
    try {
        $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
        $task.Wait(1200) | Out-Null
        if ($task.Status -eq 'RanToCompletion') { return $task.Result }
    } catch {}
    return $null
}

$mediaManager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$prevRx = 0L
$prevTx = 0L
$prevNetTime = [DateTime]::UtcNow

function Get-NetBytes {
    $rx = 0L
    $tx = 0L
    try {
        foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            if ($nic.OperationalStatus -eq 'Up' -and $nic.NetworkInterfaceType -ne 'Loopback') {
                $stats = $nic.GetIPv4Statistics()
                $rx += $stats.BytesReceived
                $tx += $stats.BytesSent
            }
        }
    } catch {}
    return @($rx, $tx)
}

$initNet = Get-NetBytes
$prevRx = $initNet[0]
$prevTx = $initNet[1]

$lastThumbKey = ""
$cachedThumb = $null

function Get-ThumbnailBase64($thumbRef, $key) {
    if ($null -eq $thumbRef) { return $null }
    if ($key -eq $script:lastThumbKey -and $null -ne $script:cachedThumb) {
        return $script:cachedThumb
    }
    try {
        $stream = Await-WinRT ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return $null }
        $netStream = $asStreamMethod.Invoke($null, @($stream))
        if ($null -eq $netStream) { return $null }
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        $bytes = $ms.ToArray()
        $netStream.Dispose()
        $ms.Dispose()
        if ($bytes.Length -eq 0 -or $bytes.Length -gt 786432) { return $null }

        # Detect JPEG vs PNG header for data URL
        $mime = if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) {
            "image/jpeg"
        } else {
            "image/png"
        }
        $b64 = "data:$mime;base64," + [Convert]::ToBase64String($bytes)
        $script:lastThumbKey = $key
        $script:cachedThumb = $b64
        return $b64
    } catch {
        return $null
    }
}

function Invoke-MediaCommand($cmd) {
    if ($null -eq $mediaManager) { return }
    $session = $mediaManager.GetCurrentSession()
    if ($null -eq $session) { return }

    if ($cmd -eq "media:toggle") {
        Await-WinRT ($session.TryTogglePlayPauseAsync()) ([bool]) | Out-Null
    }
    elseif ($cmd -eq "media:next") {
        Await-WinRT ($session.TrySkipNextAsync()) ([bool]) | Out-Null
    }
    elseif ($cmd -eq "media:prev") {
        Await-WinRT ($session.TrySkipPreviousAsync()) ([bool]) | Out-Null
    }
    elseif ($cmd -eq "media:rewind") {
        $tl = $session.GetTimelineProperties()
        $pos = [Math]::Max(0, ($tl.Position.TotalSeconds - 10))
        Await-WinRT ($session.TryChangePlaybackPositionAsync([long]($pos * 10000000))) ([bool]) | Out-Null
    }
    elseif ($cmd -eq "media:forward") {
        $tl = $session.GetTimelineProperties()
        $pos = [Math]::Min($tl.EndTime.TotalSeconds, ($tl.Position.TotalSeconds + 10))
        Await-WinRT ($session.TryChangePlaybackPositionAsync([long]($pos * 10000000))) ([bool]) | Out-Null
    }
    elseif ($cmd.StartsWith("media:seek:")) {
        $sec = [double]$cmd.Substring(11)
        Await-WinRT ($session.TryChangePlaybackPositionAsync([long]([Math]::Max(0, $sec) * 10000000))) ([bool]) | Out-Null
    }
}

Add-Type -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Threading;

public static class StdinHub {
    public static readonly ConcurrentQueue<string> Queue = new ConcurrentQueue<string>();
    public static void Start() {
        var t = new Thread(() => {
            try {
                while (true) {
                    string line = Console.ReadLine();
                    if (line == null) break;
                    line = line.Trim();
                    if (line.Length > 0) Queue.Enqueue(line);
                }
            } catch {}
        });
        t.IsBackground = true;
        t.Start();
    }
}
"@
[StdinHub]::Start()

$tickCount = 0
$lastGpuPct = 0

while ($true) {
    # 1. Process any incoming commands
    $cmdLine = $null
    while ([StdinHub]::Queue.TryDequeue([ref]$cmdLine)) {
        Invoke-MediaCommand $cmdLine
    }

    # 2. Network speed
    $now = [DateTime]::UtcNow
    $elapsed = [Math]::Max(0.1, ($now - $prevNetTime).TotalSeconds)
    $curNet = Get-NetBytes
    $rxBps = [Math]::Max(0, [long](($curNet[0] - $prevRx) / $elapsed))
    $txBps = [Math]::Max(0, [long](($curNet[1] - $prevTx) / $elapsed))
    $prevRx = $curNet[0]
    $prevTx = $curNet[1]
    $prevNetTime = $now

    # 3. GPU %
    if ($tickCount % 2 -eq 0) {
        try {
            $gpuSamples = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D'" -ErrorAction SilentlyContinue
            if ($gpuSamples) {
                $sum = ($gpuSamples | Measure-Object -Property UtilizationPercentage -Sum).Sum
                $lastGpuPct = [Math]::Min(100, [int][Math]::Round($sum))
            }
        } catch {}
    }
    $tickCount++

    # 4. Universal Media State
    $mediaObj = $null
    if ($null -ne $mediaManager) {
        $session = $mediaManager.GetCurrentSession()
        if ($null -ne $session) {
            $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $playback = $session.GetPlaybackInfo()
            $timeline = $session.GetTimelineProperties()

            if ($null -ne $props -and ($props.Title -or $props.Artist)) {
                $appId = [string]$session.SourceAppUserModelId
                $appName = ($appId -split '!' | Select-Object -First 1) -replace '\.exe$',''
                $key = "$($props.Title)|$($props.Artist)"
                $thumb = Get-ThumbnailBase64 $props.Thumbnail $key

                $isPlaying = $false
                if ($null -ne $playback) {
                    $isPlaying = ($playback.PlaybackStatus.ToString() -eq 'Playing')
                }

                $posSec = 0
                $durSec = 0
                if ($null -ne $timeline) {
                    $durSec = [Math]::Max(0, [int]$timeline.EndTime.TotalSeconds)
                    $rawPos = $timeline.Position.TotalSeconds
                    if ($isPlaying -and $timeline.LastUpdatedTime.Year -gt 2000) {
                        $delta = ([DateTimeOffset]::UtcNow - $timeline.LastUpdatedTime).TotalSeconds
                        if ($delta -gt 0 -and $delta -lt 3600) {
                            $rawPos += $delta
                        }
                    }
                    $posSec = [Math]::Max(0, [int][Math]::Round($rawPos))
                    if ($durSec -gt 0 -and $posSec -gt $durSec) {
                        $posSec = $durSec
                    }
                }

                $mediaObj = @{
                    title = [string]$props.Title
                    artist = [string]$props.Artist
                    sourceApp = $appName
                    isPlaying = $isPlaying
                    positionSec = $posSec
                    durationSec = $durSec
                    thumbnail = $thumb
                }
            }
        }
    }

    $payload = @{
        gpuPct = $lastGpuPct
        netDownBps = $rxBps
        netUpBps = $txBps
        media = $mediaObj
    } | ConvertTo-Json -Compress -Depth 4

    [Console]::Out.WriteLine($payload)
    [Console]::Out.Flush()

    # Sleep in 100ms slices so media commands execute immediately
    for ($i = 0; $i -lt 8; $i++) {
        if (-not [StdinHub]::Queue.IsEmpty) { break }
        Start-Sleep -Milliseconds 100
    }
}
