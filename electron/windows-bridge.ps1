$ErrorActionPreference = 'SilentlyContinue'

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Windows.Forms
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
[Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime] | Out-Null
[Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime] | Out-Null

# C# StdinHub + CoreAudio Volume COM wrapper (runs natively in Windows PowerShell 5.1)
Add-Type -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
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

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumerator {}

public static class CoreAudioHelper {
    private static IAudioEndpointVolume GetEndpoint() {
        var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
        IMMDevice dev;
        enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
        var iid = typeof(IAudioEndpointVolume).GUID;
        object ep;
        dev.Activate(ref iid, 23, IntPtr.Zero, out ep);
        return (IAudioEndpointVolume)ep;
    }

    public static int GetVolume() {
        try {
            float v;
            GetEndpoint().GetMasterVolumeLevelScalar(out v);
            return (int)Math.Round(v * 100f);
        } catch { return 50; }
    }

    public static void SetVolume(int pct) {
        try {
            float v = Math.Max(0f, Math.Min(1f, pct / 100f));
            GetEndpoint().SetMasterVolumeLevelScalar(v, Guid.Empty);
        } catch {}
    }
}

public static class DdcBrightnessHelper {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    public struct PHYSICAL_MONITOR {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string szPhysicalMonitorDescription;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint pdwNumberOfPhysicalMonitors);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint dwPhysicalMonitorArraySize, [Out] PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool GetMonitorBrightness(IntPtr hMonitor, out uint pdwMinimumBrightness, out uint pdwCurrentBrightness, out uint pdwMaximumBrightness);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool SetMonitorBrightness(IntPtr hMonitor, uint dwNewBrightness);

    [DllImport("dxva2.dll", SetLastError = true)]
    private static extern bool DestroyPhysicalMonitors(uint dwPhysicalMonitorArraySize, PHYSICAL_MONITOR[] pPhysicalMonitorArray);

    public static int GetBrightness() {
        try {
            IntPtr hm = MonitorFromPoint(new POINT { X = 100, Y = 100 }, 2);
            uint count = 0;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hm, out count) || count == 0) return -1;
            var arr = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hm, count, arr)) return -1;
            try {
                uint min = 0, cur = 0, max = 0;
                if (GetMonitorBrightness(arr[0].hPhysicalMonitor, out min, out cur, out max) && max > min) {
                    return (int)Math.Round(((double)(cur - min) / (double)(max - min)) * 100.0);
                }
            } finally {
                DestroyPhysicalMonitors(count, arr);
            }
        } catch {}
        return -1;
    }

    public static bool SetBrightness(int pct) {
        try {
            int clamped = Math.Max(0, Math.Min(100, pct));
            IntPtr hm = MonitorFromPoint(new POINT { X = 100, Y = 100 }, 2);
            uint count = 0;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hm, out count) || count == 0) return false;
            var arr = new PHYSICAL_MONITOR[count];
            if (!GetPhysicalMonitorsFromHMONITOR(hm, count, arr)) return false;
            bool ok = false;
            try {
                for (int i = 0; i < count; i++) {
                    uint min = 0, cur = 0, max = 0;
                    if (GetMonitorBrightness(arr[i].hPhysicalMonitor, out min, out cur, out max) && max > min) {
                        uint target = (uint)Math.Round(min + (clamped / 100.0) * (max - min));
                        if (SetMonitorBrightness(arr[i].hPhysicalMonitor, target)) ok = true;
                    }
                }
            } finally {
                DestroyPhysicalMonitors(count, arr);
            }
            return ok;
        } catch {}
        return false;
    }
}

public static class WindowFocusHelper {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public int dwFlags;
    }

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] private static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder lpClassName, int nMaxCount);

    public static void GetActiveWindowInfo(out string procName, out bool isFullscreen) {
        procName = "";
        isFullscreen = false;
        try {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return;

            uint pid = 0;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid != 0) {
                var p = System.Diagnostics.Process.GetProcessById((int)pid);
                procName = p.ProcessName.ToLowerInvariant() + ".exe";
            }

            var sb = new System.Text.StringBuilder(64);
            GetClassName(hwnd, sb, sb.Capacity);
            string cls = sb.ToString();
            if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") {
                return;
            }

            RECT wr;
            if (!GetWindowRect(hwnd, out wr)) return;
            IntPtr mon = MonitorFromWindow(hwnd, 2);
            var mi = new MONITORINFO();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            if (GetMonitorInfo(mon, ref mi)) {
                isFullscreen = (wr.Left <= mi.rcMonitor.Left && wr.Top <= mi.rcMonitor.Top &&
                                wr.Right >= mi.rcMonitor.Right && wr.Bottom >= mi.rcMonitor.Bottom);
            }
        } catch {}
    }
}

public static class AltShiftWatcher {
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vKey);
    private static volatile bool _triggered = false;

    public static void Start() {
        var t = new Thread(() => {
            bool armed = false;
            bool otherKey = false;
            DateTime armedAt = DateTime.MinValue;
            DateTime lastFire = DateTime.MinValue;
            while (true) {
                try {
                    bool alt = (GetAsyncKeyState(0x12) & 0x8000) != 0;
                    bool shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
                    if (alt && shift) {
                        if (!armed) {
                            armed = true;
                            otherKey = false;
                            armedAt = DateTime.UtcNow;
                        } else if (!otherKey) {
                            for (int vk = 0x20; vk <= 0x5A; vk++) {
                                if ((GetAsyncKeyState(vk) & 0x8000) != 0) { otherKey = true; break; }
                            }
                            if (!otherKey && ((GetAsyncKeyState(0x09) & 0x8000) != 0 || (GetAsyncKeyState(0x0D) & 0x8000) != 0 || (GetAsyncKeyState(0x1B) & 0x8000) != 0)) {
                                otherKey = true;
                            }
                        }
                    } else if (armed) {
                        var now = DateTime.UtcNow;
                        if (!otherKey && (now - armedAt).TotalMilliseconds < 1200 && (now - lastFire).TotalMilliseconds > 400) {
                            lastFire = now;
                            _triggered = true;
                        }
                        armed = false;
                        otherKey = false;
                    }
                } catch {}
                Thread.Sleep(25);
            }
        });
        t.IsBackground = true;
        t.Start();
    }

    public static bool ConsumeTriggered() {
        if (!_triggered) return false;
        _triggered = false;
        return true;
    }
}
"@
Add-Type -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class ShellIconExtractor {
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory {
        void GetImage([In, MarshalAs(UnmanagedType.Struct)] SIZE size, [In] int flags, out IntPtr phbm);
    }
    [StructLayout(LayoutKind.Sequential)]
    struct SIZE { public int cx; public int cy; }
    [StructLayout(LayoutKind.Sequential)]
    struct BITMAP {
        public int bmType; public int bmWidth; public int bmHeight;
        public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct BITMAPINFOHEADER {
        public int biSize; public int biWidth; public int biHeight;
        public short biPlanes; public short biBitCount; public int biCompression;
        public int biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter;
        public int biClrUsed; public int biClrImportant;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItemImageFactory ppv);
    [DllImport("gdi32.dll")]
    static extern bool DeleteObject(IntPtr hObject);
    [DllImport("gdi32.dll")]
    static extern int GetObject(IntPtr hgdiobj, int cbBuffer, ref BITMAP lpvObject);
    [DllImport("gdi32.dll")]
    static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")]
    static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")]
    static extern int GetDIBits(IntPtr hdc, IntPtr hbmp, uint uStartScan, uint cScanLines, byte[] lpvBits, ref BITMAPINFOHEADER lpbi, uint uUsage);

    public static string GetBase64(string parsingName, int size) {
        IntPtr hbm = IntPtr.Zero;
        try {
            IShellItemImageFactory factory;
            SHCreateItemFromParsingName(parsingName, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out factory);
            factory.GetImage(new SIZE { cx = size, cy = size }, 0x00000008, out hbm);
            if (hbm == IntPtr.Zero) return "";
            BITMAP bm = new BITMAP();
            GetObject(hbm, Marshal.SizeOf(typeof(BITMAP)), ref bm);
            int w = bm.bmWidth;
            int h = bm.bmHeight;
            if (w <= 0 || h <= 0) return "";
            var bmi = new BITMAPINFOHEADER();
            bmi.biSize = Marshal.SizeOf(typeof(BITMAPINFOHEADER));
            bmi.biWidth = w;
            bmi.biHeight = -h;
            bmi.biPlanes = 1;
            bmi.biBitCount = 32;
            bmi.biCompression = 0;
            byte[] pixels = new byte[w * h * 4];
            IntPtr hdc = CreateCompatibleDC(IntPtr.Zero);
            try {
                GetDIBits(hdc, hbm, 0, (uint)h, pixels, ref bmi, 0);
            } finally {
                DeleteDC(hdc);
            }
            using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
                var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
                Marshal.Copy(pixels, 0, data.Scan0, pixels.Length);
                bmp.UnlockBits(data);
                using (var ms = new MemoryStream()) {
                    bmp.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            }
        } catch {
            return "";
        } finally {
            if (hbm != IntPtr.Zero) DeleteObject(hbm);
        }
    }
}
"@ -ReferencedAssemblies System.Drawing
[StdinHub]::Start()
[AltShiftWatcher]::Start()

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

$asStreamMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethod(
    'AsStreamForRead',
    [Type[]]@([Windows.Storage.Streams.IInputStream])
)

function Await-WinRT($op, $resultType, $timeoutMs = 2500) {
    if ($null -eq $op) { return $null }
    try {
        $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
        $task.Wait($timeoutMs) | Out-Null
        if ($task.Status -eq 'RanToCompletion') { return $task.Result }
    } catch {}
    return $null
}

Await-WinRT ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null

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
$cachedThumbBytes = 0

function Get-ThumbnailBase64($thumbRef, $key) {
    if ($key -ne $script:lastThumbKey) {
        $script:lastThumbKey = $key
        $script:cachedThumb = $null
        $script:cachedThumbBytes = 0
    }
    if ($null -eq $thumbRef) { return $script:cachedThumb }
    if ($null -ne $script:cachedThumb -and $script:cachedThumbBytes -gt 4096) {
        return $script:cachedThumb
    }
    try {
        $stream = Await-WinRT ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return $script:cachedThumb }
        $netStream = $asStreamMethod.Invoke($null, @($stream))
        if ($null -eq $netStream) { return $script:cachedThumb }
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        $bytes = $ms.ToArray()
        $netStream.Dispose()
        $ms.Dispose()
        if ($bytes.Length -eq 0 -or $bytes.Length -gt 786432) { return $script:cachedThumb }

        if ($bytes.Length -gt $script:cachedThumbBytes) {
            $mime = if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) {
                "image/jpeg"
            } else {
                "image/png"
            }
            $script:cachedThumb = "data:$mime;base64," + [Convert]::ToBase64String($bytes)
            $script:cachedThumbBytes = $bytes.Length
        }
        return $script:cachedThumb
    } catch {
        return $script:cachedThumb
    }
}

function Get-BrightnessPct {
    try {
        $b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -ne $b) { return [int]$b.CurrentBrightness }
    } catch {}
    try {
        return [DdcBrightnessHelper]::GetBrightness()
    } catch {}
    return -1
}

function Set-BrightnessPct($pct) {
    $clamped = [Math]::Max(0, [Math]::Min(100, [int]$pct))
    try {
        $methods = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -ne $methods) {
            Invoke-CimMethod -InputObject $methods -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = $clamped } | Out-Null
            return
        }
    } catch {}
    try {
        [DdcBrightnessHelper]::SetBrightness($clamped) | Out-Null
    } catch {}
}

function Get-WifiSsid {
    try {
        $out = netsh wlan show interfaces 2>$null
        foreach ($line in $out) {
            if ($line -match '^\s*SSID\s*:\s*(.+)$') {
                $ssid = $Matches[1].Trim()
                if ($ssid) { return $ssid }
            }
        }
    } catch {}
    return ""
}

function Get-BluetoothCount {
    try {
        $devs = Get-PnpDevice -Class Bluetooth -Status OK -ErrorAction SilentlyContinue | Where-Object {
            $_.FriendlyName -and $_.FriendlyName -notmatch 'Adapter|Radio|Enumerator|Transport|Protocol|Service'
        }
        if ($devs) { return @($devs).Count }
    } catch {}
    return 0
}

function Get-BatteryInfo {
    try {
        $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
        $hasBattery = ($ps.BatteryChargeStatus -band [System.Windows.Forms.BatteryChargeStatus]::NoSystemBattery) -eq 0
        $pct = [Math]::Min(100, [Math]::Max(0, [int][Math]::Round($ps.BatteryLifePercent * 100)))
        $charging = ($ps.PowerLineStatus -eq [System.Windows.Forms.PowerLineStatus]::Online)
        return @{ hasBattery = $hasBattery; pct = $pct; charging = $charging }
    } catch {
        return @{ hasBattery = $false; pct = 100; charging = $true }
    }
}

function Get-RadioStates {
    $wifiOn = $false
    $btOn = $false
    $hasWifi = $false
    $hasBt = $false
    try {
        $radios = Await-WinRT ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        if ($null -ne $radios) {
            foreach ($r in $radios) {
                if ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi) {
                    $hasWifi = $true
                    if ($r.State -eq [Windows.Devices.Radios.RadioState]::On) { $wifiOn = $true }
                }
                elseif ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) {
                    $hasBt = $true
                    if ($r.State -eq [Windows.Devices.Radios.RadioState]::On) { $btOn = $true }
                }
            }
        }
    } catch {}
    $airplaneOn = $false
    try {
        $regVal = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\RadioManagement\SystemRadioState' -ErrorAction SilentlyContinue).'(default)'
        if ($regVal -eq 1) { $airplaneOn = $true }
    } catch {}
    if (-not $airplaneOn -and ($hasWifi -or $hasBt) -and (-not $wifiOn) -and (-not $btOn)) {
        $airplaneOn = $true
    }
    return @{ wifiEnabled = $wifiOn; bluetoothEnabled = $btOn; airplaneMode = $airplaneOn }
}

function Toggle-RadioKind($kindName) {
    try {
        Await-WinRT ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null
        $radios = Await-WinRT ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        if ($null -eq $radios) { return }
        $kind = [Windows.Devices.Radios.RadioKind]::$kindName
        foreach ($r in $radios) {
            if ($r.Kind -eq $kind) {
                $target = if ($r.State -eq [Windows.Devices.Radios.RadioState]::On) {
                    [Windows.Devices.Radios.RadioState]::Off
                } else {
                    [Windows.Devices.Radios.RadioState]::On
                }
                Await-WinRT ($r.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus]) 3500 | Out-Null
            }
        }
    } catch {}
}

function Toggle-AirplaneMode {
    try {
        Await-WinRT ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null
        $radios = Await-WinRT ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        if ($null -eq $radios) { return }
        $anyOn = $false
        foreach ($r in $radios) {
            if (($r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi -or $r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) -and $r.State -eq [Windows.Devices.Radios.RadioState]::On) {
                $anyOn = $true
                break
            }
        }
        $target = if ($anyOn) { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
        foreach ($r in $radios) {
            if ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi -or $r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth -or $r.Kind -eq [Windows.Devices.Radios.RadioKind]::MobileBroadband) {
                Await-WinRT ($r.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus]) 3500 | Out-Null
            }
        }
    } catch {}
}

function Invoke-BridgeCommand($cmd) {
    if ($cmd.StartsWith("volume:set:")) {
        $val = [int]$cmd.Substring(11)
        [CoreAudioHelper]::SetVolume($val)
        return
    }
    if ($cmd.StartsWith("brightness:set:")) {
        $val = [int]$cmd.Substring(15)
        Set-BrightnessPct $val
        $script:lastBrightness = $val
        return
    }
    if ($cmd -eq "toggle:wifi") {
        Toggle-RadioKind "WiFi"
        $script:lastRadios = Get-RadioStates
        $script:lastWifi = Get-WifiSsid
        return
    }
    if ($cmd -eq "toggle:bluetooth") {
        Toggle-RadioKind "Bluetooth"
        $script:lastRadios = Get-RadioStates
        $script:lastBtCount = Get-BluetoothCount
        return
    }
    if ($cmd -eq "toggle:airplane") {
        Toggle-AirplaneMode
        $script:lastRadios = Get-RadioStates
        $script:lastWifi = Get-WifiSsid
        $script:lastBtCount = Get-BluetoothCount
        return
    }
    if ($cmd -eq "open:wifi") {
        Start-Process "ms-settings:network-wifi"
        return
    }
    if ($cmd -eq "open:bluetooth") {
        Start-Process "ms-settings:bluetooth"
        return
    }
    if ($cmd -eq "open:airplane") {
        Start-Process "ms-settings:network-airplanemode"
        return
    }
    if ($cmd -eq "open:notifications") {
        Start-Process "ms-settings:notifications"
        return
    }
    if ($cmd -eq "toggle:hotspot") {
        try {
            $prof = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
            if ($null -ne $prof) {
                $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($prof)
                if ($tm.TetheringOperationalState -eq [Windows.Networking.NetworkOperators.TetheringOperationalState]::On) {
                    Await-WinRT ($tm.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) 5000 | Out-Null
                    $script:lastHotspot = $false
                } else {
                    $res = Await-WinRT ($tm.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) 5000
                    $script:lastHotspot = ($tm.TetheringOperationalState -eq [Windows.Networking.NetworkOperators.TetheringOperationalState]::On -or ($null -ne $res -and $res.Status -eq [Windows.Networking.NetworkOperators.TetheringOperationStatus]::Success))
                }
            } else {
                Start-Process "ms-settings:network-mobilehotspot"
            }
        } catch {
            Start-Process "ms-settings:network-mobilehotspot"
        }
        return
    }
    if ($cmd -eq "open:qr-scanner") {
        Start-Process "microsoft.windows.camera:"
        return
    }
    if ($cmd -eq "open:screenshot") {
        Start-Process "ms-screenclip:"
        return
    }
    if ($cmd -eq "system:lock") {
        Start-Process "rundll32.exe" -ArgumentList "user32.dll,LockWorkStation"
        return
    }
    if ($cmd -eq "system:sleep") {
        [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false) | Out-Null
        return
    }
    if ($cmd -eq "system:restart") {
        Start-Process "$env:SystemRoot\System32\shutdown.exe" -ArgumentList "/r /t 0" -WindowStyle Hidden
        return
    }
    if ($cmd -eq "system:shutdown") {
        Start-Process "$env:SystemRoot\System32\shutdown.exe" -ArgumentList "/s /t 0" -WindowStyle Hidden
        return
    }
    if ($cmd -eq "system:signout") {
        Start-Process "$env:SystemRoot\System32\shutdown.exe" -ArgumentList "/l" -WindowStyle Hidden
        return
    }
    if ($cmd -eq "system:empty-recycle-bin") {
        try { Clear-RecycleBin -Force -ErrorAction SilentlyContinue | Out-Null } catch {}
        return
    }
    if ($cmd -eq "system:toggle-windows-theme") {
        try {
            $regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
            $cur = (Get-ItemProperty -Path $regPath -Name "AppsUseLightTheme" -ErrorAction SilentlyContinue).AppsUseLightTheme
            $nextVal = if ($cur -eq 1) { 0 } else { 1 }
            Set-ItemProperty -Path $regPath -Name "AppsUseLightTheme" -Value $nextVal -Type DWord
            Set-ItemProperty -Path $regPath -Name "SystemUsesLightTheme" -Value $nextVal -Type DWord
        } catch {}
        return
    }
    if ($cmd.StartsWith("icon:")) {
        $payload = $cmd.Substring(5)
        $sep = $payload.IndexOf("|")
        if ($sep -gt 0) {
            $reqId = $payload.Substring(0, $sep)
            $parsingName = $payload.Substring($sep + 1)
            $b64 = [ShellIconExtractor]::GetBase64($parsingName, 32)
            $dataUrl = if ($b64.Length -gt 0) { "data:image/png;base64,$b64" } else { "" }
            Write-Output ((@{ iconReqId = $reqId; dataUrl = $dataUrl }) | ConvertTo-Json -Compress)
        }
        return
    }
    if ($cmd.StartsWith("apps:")) {
        $reqId = $cmd.Substring(5)
        $list = @()
        try {
            $list = @(Get-StartApps | ForEach-Object { @{ name = $_.Name; appId = $_.AppID } })
        } catch {
            $list = @()
        }
        $appPaths = @()
        try {
            $regKeys = Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\*", "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\*" -ErrorAction SilentlyContinue
            foreach ($k in $regKeys) {
                $exe = ($k.'(default)' -as [string])
                if ($exe) { $exe = $exe.Trim().Trim('"') }
                if ($exe -and $exe -match '\.exe$' -and (Test-Path $exe)) {
                    $desc = $null
                    try { $desc = (Get-Item $exe).VersionInfo.FileDescription } catch {}
                    if (-not $desc) { $desc = [System.IO.Path]::GetFileNameWithoutExtension($exe) }
                    $appPaths += @{ name = $desc.Trim(); path = $exe }
                }
            }
        } catch {}
        Write-Output ((@{ appsReqId = $reqId; apps = $list; appPaths = $appPaths }) | ConvertTo-Json -Compress -Depth 4)
        return
    }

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

$tickCount = 0
$lastGpuPct = 0
$lastWifi = ""
$lastBtCount = 0
$lastBrightness = -1
$lastRadios = @{ wifiEnabled = $false; bluetoothEnabled = $false; airplaneMode = $false }
$lastHotspot = $false

while ($true) {
    $cmdLine = $null
    $pendingVolumeCmd = $null
    $pendingBrightCmd = $null
    while ([StdinHub]::Queue.TryDequeue([ref]$cmdLine)) {
        if ($cmdLine.StartsWith("volume:set:")) {
            $pendingVolumeCmd = $cmdLine
        } elseif ($cmdLine.StartsWith("brightness:set:")) {
            $pendingBrightCmd = $cmdLine
        } else {
            Invoke-BridgeCommand $cmdLine
        }
    }
    if ($null -ne $pendingVolumeCmd) { Invoke-BridgeCommand $pendingVolumeCmd }
    if ($null -ne $pendingBrightCmd) { Invoke-BridgeCommand $pendingBrightCmd }

    # Network speed
    $now = [DateTime]::UtcNow
    $elapsed = [Math]::Max(0.1, ($now - $prevNetTime).TotalSeconds)
    $curNet = Get-NetBytes
    $rxBps = [Math]::Max(0, [long](($curNet[0] - $prevRx) / $elapsed))
    $txBps = [Math]::Max(0, [long](($curNet[1] - $prevTx) / $elapsed))
    $prevRx = $curNet[0]
    $prevTx = $curNet[1]
    $prevNetTime = $now

    # GPU % every 2 ticks; Wi-Fi / BT / Brightness every 5 ticks
    if ($tickCount % 2 -eq 0) {
        try {
            $gpuSamples = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D'" -ErrorAction SilentlyContinue
            if ($gpuSamples) {
                $sum = ($gpuSamples | Measure-Object -Property UtilizationPercentage -Sum).Sum
                $lastGpuPct = [Math]::Min(100, [int][Math]::Round($sum))
            }
        } catch {}
    }
    if ($tickCount % 5 -eq 0) {
        $lastWifi = Get-WifiSsid
        $lastBtCount = Get-BluetoothCount
        $lastBrightness = Get-BrightnessPct
        $lastRadios = Get-RadioStates
        try {
            $prof = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
            if ($null -ne $prof) {
                $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($prof)
                $lastHotspot = ($tm.TetheringOperationalState -eq [Windows.Networking.NetworkOperators.TetheringOperationalState]::On)
            } else {
                $lastHotspot = $false
            }
        } catch { $lastHotspot = $false }
    }
    $tickCount++

    $volumePct = [CoreAudioHelper]::GetVolume()
    $battery = Get-BatteryInfo

    # Universal Media State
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
                    $posSec = [Math]::Max(0, [Math]::Round($rawPos, 2))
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

    $activeProc = ""
    $isFull = $false
    try {
        [WindowFocusHelper]::GetActiveWindowInfo([ref]$activeProc, [ref]$isFull)
    } catch {}

    $payload = @{
        gpuPct = $lastGpuPct
        netDownBps = $rxBps
        netUpBps = $txBps
        volumePct = $volumePct
        brightnessPct = $lastBrightness
        wifiSsid = $lastWifi
        wifiEnabled = [bool]$lastRadios.wifiEnabled
        bluetoothCount = $lastBtCount
        bluetoothEnabled = [bool]$lastRadios.bluetoothEnabled
        airplaneMode = [bool]$lastRadios.airplaneMode
        hotspotEnabled = [bool]$lastHotspot
        activeProcess = $activeProc
        isFullscreen = [bool]$isFull
        battery = $battery
        media = $mediaObj
    } | ConvertTo-Json -Compress -Depth 4

    [Console]::Out.WriteLine($payload)
    [Console]::Out.Flush()

    for ($i = 0; $i -lt 16; $i++) {
        if ([AltShiftWatcher]::ConsumeTriggered()) {
            [Console]::Out.WriteLine('{"hotkey":"command"}')
            [Console]::Out.Flush()
        }
        if (-not [StdinHub]::Queue.IsEmpty) { break }
        Start-Sleep -Milliseconds 50
    }
}
