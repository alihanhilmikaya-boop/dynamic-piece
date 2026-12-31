param([int]$OwnerPid = 0)
# Dynamic Piece yardimcisi: calan medya, simgeler, on plandaki pencere, masaustu simgeleri.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
function Send($type, $data, $id) {
    $o = @{ type = $type; data = $data }
    if ($null -ne $id) { $o.id = $id }
    $out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 4))
}

Add-Type -AssemblyName PresentationCore, WindowsBase, System.Xaml, System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies PresentationCore, WindowsBase, System.Xaml -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

public static class DPNative
{
    public static void DesktopIcons(bool show)
    {
        IntPtr view = FindWindowEx(FindWindow("Progman", null), IntPtr.Zero, "SHELLDLL_DefView", null);
        IntPtr worker = IntPtr.Zero;
        while (view == IntPtr.Zero && (worker = FindWindowEx(IntPtr.Zero, worker, "WorkerW", null)) != IntPtr.Zero)
            view = FindWindowEx(worker, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (view == IntPtr.Zero) return;
        IntPtr list = FindWindowEx(view, IntPtr.Zero, "SysListView32", null);
        if (list != IntPtr.Zero && IsWindowVisible(list) != show) ShowWindow(list, show ? 5 : 0);
    }

    // "full": oyun / tam ekran video, "app": bir uygulama acik, "desktop"
    public static string Foreground(int ownerPid)
    {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return AnyApp(ownerPid);
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)ownerPid) return null;
        var name = new StringBuilder(64); GetClassName(h, name, 64);
        string c = name.ToString();
        if (c == "Progman" || c == "WorkerW") return "desktop";
        if (IsIconic(h) || c == "Shell_TrayWnd" || c == "XamlExplorerHostIslandWindow"
            || c == "Windows.UI.Core.CoreWindow" || c == "MultitaskingViewFrame" || c == "ForegroundStaging") return AnyApp(ownerPid);
        IntPtr mon = MonitorFromWindow(h, 2);
        if (mon != MonitorFromWindow(IntPtr.Zero, 1)) return AnyApp(ownerPid); // baska ekran
        RECT r; GetWindowRect(h, out r);
        var mi = new MONITORINFO(); mi.size = Marshal.SizeOf(typeof(MONITORINFO));
        GetMonitorInfo(mon, ref mi);
        bool covers = r.l <= mi.mon.l && r.t <= mi.mon.t && r.r >= mi.mon.r && r.b >= mi.mon.b;
        bool caption = (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
        if (covers && !caption) return "full";
        return "app";
    }

    // On planda gorev cubugu ya da hicbir sey yokken: ana ekranda acik pencere kaldi mi?
    static string AnyApp(int ownerPid)
    {
        bool found = false;
        IntPtr primary = MonitorFromWindow(IntPtr.Zero, 1);
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h) || IsIconic(h) || GetWindowTextLength(h) == 0) return true;
            if ((GetWindowLong(h, -20) & 0x08000080) != 0) return true; // arac pencereleri
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == (uint)ownerPid) return true;
            int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            var name = new StringBuilder(64); GetClassName(h, name, 64);
            if (name.ToString() == "Progman" || name.ToString() == "WorkerW") return true;
            RECT r; GetWindowRect(h, out r);
            if (r.r - r.l < 80 || r.b - r.t < 60 || MonitorFromWindow(h, 2) != primary) return true;
            found = true; return false;
        }, IntPtr.Zero);
        return found ? "app" : "desktop";
    }

    // Gezgin'den ya da masaustunden dosya suruklenirken Windows suruklenen resmi ayri bir pencerede cizer
    public static bool FileDrag()
    {
        if (((GetAsyncKeyState(1) | GetAsyncKeyState(2)) & 0x8000) == 0) return false;
        IntPtr img = FindWindow("SysDragImage", null);
        if (img == IntPtr.Zero || !IsWindowVisible(img)) return false;
        var name = new StringBuilder(64); GetClassName(GetForegroundWindow(), name, 64);
        string c = name.ToString();
        return c == "CabinetWClass" || c == "ExploreWClass" || c == "Progman" || c == "WorkerW" || c == "#32770";
    }

    public static long BinCount()
    {
        var q = new RBINFO(); q.size = Marshal.SizeOf(typeof(RBINFO));
        return SHQueryRecycleBin(null, ref q) == 0 ? q.items : -1;
    }

    // --- Izin penceresi acabilen islemler ayri is parcaciginda; sonuc kuyruga duser ---
    static readonly System.Collections.Generic.Queue<bool> results = new System.Collections.Generic.Queue<bool>();
    public static int Result() { lock (results) { return results.Count == 0 ? -1 : results.Dequeue() ? 1 : 0; } }
    static void Sta(System.Threading.ThreadStart f)
    {
        var t = new System.Threading.Thread(f); t.SetApartmentState(System.Threading.ApartmentState.STA); t.IsBackground = true; t.Start();
    }
    public static void ShellOp(string op, string from, string to)
    {
        Sta(delegate()
        {
            bool ok = false;
            try
            {
                var o = new FILEOP(); o.func = op == "delete" ? 3u : 4u; o.from = from + "\0"; o.to = op == "delete" ? null : to + "\0";
                o.flags = 0x0040 | 0x0010; // geri alinabilir, "emin misin" sorma
                ok = SHFileOperation(ref o) == 0 && !o.aborted && !File.Exists(from);
            }
            finally { lock (results) results.Enqueue(ok); }
        });
    }
    public static void RunAs(string path)
    {
        Sta(delegate()
        {
            try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(path) { UseShellExecute = true, Verb = "runas" }); }
            catch (System.ComponentModel.Win32Exception) { }
        });
    }
    public static void Properties(string path)
    {
        Sta(delegate() { if (SHObjectProperties(IntPtr.Zero, 2, path, null)) System.Windows.Threading.Dispatcher.Run(); });
    }

    // Windows kendi onay penceresini gosterir; dongu beklemesin diye ayri is parcacigi
    public static void EmptyBin()
    {
        var t = new System.Threading.Thread(delegate() { SHEmptyRecycleBin(IntPtr.Zero, null, 0); });
        t.SetApartmentState(System.Threading.ApartmentState.STA); t.IsBackground = true; t.Start();
    }

    public static void MediaKey(byte vk) { keybd_event(vk, 0, 1, UIntPtr.Zero); keybd_event(vk, 0, 3, UIntPtr.Zero); }

    public static string Icon(string path, int size)
    {
        // Yalnizca kucuk simgesi olan dosyalarda Windows onu buyuk, bos bir cercevenin ortasina koyar; o zaman kucuk boyu iste
        foreach (int s in new int[] { size, 96, 64, 48 })
        {
            BitmapSource img = Load(path, s);
            if (img == null) continue;
            if (s > 48 && Framed(img)) continue;
            var enc = new PngBitmapEncoder();
            enc.Frames.Add(BitmapFrame.Create(img));
            using (var ms = new MemoryStream()) { enc.Save(ms); return Convert.ToBase64String(ms.ToArray()); }
        }
        return null;
    }

    static bool Framed(BitmapSource src)
    {
        int w = src.PixelWidth, h = src.PixelHeight; if (w < 60 || h < 60) return false;
        var img = new FormatConvertedBitmap(src, PixelFormats.Bgra32, null, 0);
        var px = new byte[w * h * 4]; img.CopyPixels(px, w * 4, 0);
        // Kenarla ortadaki resim arasindaki halka bossa cercevedir
        int a = 0, n = 0, m = Math.Max(4, w / 10), k = Math.Max(4, h / 10);
        for (int y = 3; y < h - 3; y++) for (int x = 3; x < w - 3; x++)
            if (x < m || x >= w - m || y < k || y >= h - k) { n++; if (px[(y * w + x) * 4 + 3] > 40) a++; }
        int edge = 0; for (int x = w / 4; x < w * 3 / 4; x++) { bool on = false; for (int y = 0; y < 3; y++) if (px[(y * w + x) * 4 + 3] > 24) on = true; if (on) edge++; }
        return a * 50 < n && edge > w * 2 / 5;
    }

    static BitmapSource Load(string path, int size)
    {
        IntPtr bmp = IntPtr.Zero;
        try
        {
            Guid id = typeof(IShellItemImageFactory).GUID;
            IShellItemImageFactory f;
            SHCreateItemFromParsingName(path, IntPtr.Zero, ref id, out f);
            if (f.GetImage(new SIZE { cx = size, cy = size }, 0, out bmp) != 0) return null;
            BitmapSource src = Imaging.CreateBitmapSourceFromHBitmap(bmp, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
            return Trim(src);
        }
        finally { if (bmp != IntPtr.Zero) DeleteObject(bmp); }
    }

    // Saydam kenar boslugunu at: butun simgeler ayni boyda gorunsun
    static BitmapSource Trim(BitmapSource src)
    {
        var img = new FormatConvertedBitmap(src, PixelFormats.Bgra32, null, 0);
        int w = img.PixelWidth, h = img.PixelHeight, x0 = w, y0 = h, x1 = -1, y1 = -1;
        var px = new byte[w * h * 4];
        img.CopyPixels(px, w * 4, 0);
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (px[(y * w + x) * 4 + 3] > 24)
                { x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
        if (x1 < 0) return img;
        return new CroppedBitmap(img, new Int32Rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1));
    }

    [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int size; public RECT mon, work; public uint flags; }
    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bmp); }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, ref Guid id, out IShellItemImageFactory item);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string cls, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] public struct RBINFO { public int size; public long bytes, items; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FILEOP
    {
        public IntPtr hwnd; public uint func; [MarshalAs(UnmanagedType.LPWStr)] public string from; [MarshalAs(UnmanagedType.LPWStr)] public string to;
        public ushort flags; [MarshalAs(UnmanagedType.Bool)] public bool aborted; public IntPtr maps; [MarshalAs(UnmanagedType.LPWStr)] public string title;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHFileOperationW")] static extern int SHFileOperation(ref FILEOP o);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern bool SHObjectProperties(IntPtr h, uint type, string name, string page);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", EntryPoint = "GetWindowTextLengthW")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHQueryRecycleBinW")] static extern int SHQueryRecycleBin(string root, ref RBINFO q);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHEmptyRecycleBinW")] static extern int SHEmptyRecycleBin(IntPtr h, string root, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][DPNative]::SetProcessDPIAware()

# --- Windows'un medya oturumlari (Spotify, tarayicidaki YouTube, ...) ---
$mgr = $null
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Await($op, [Type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $task.Wait(3000)) { throw 'zaman asimi' }
    $task.Result
}
try {
    [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    [void][Windows.Storage.Streams.IRandomAccessStreamReference, Windows.Storage.Streams, ContentType = WindowsRuntime]
    [void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { Send 'log' ("medya acilamadi: " + $_) }

function Get-Session {
    if ($null -eq $mgr) { return $null }
    $current = $mgr.GetCurrentSession()
    try {
        if ($null -ne $current -and "$($current.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing') { return $current }
        foreach ($s in $mgr.GetSessions()) { if ("$($s.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing') { return $s } }
    } catch { }
    $current
}
function Get-Cover($props) {
    if ($null -eq $props.Thumbnail) { return $null }
    $open = [Windows.Storage.Streams.IRandomAccessStreamReference].GetMethod('OpenReadAsync').Invoke($props.Thumbnail, $null)
    $ras = Await $open ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $toStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
    $net = $toStream.Invoke($null, @($ras))
    $ms = New-Object System.IO.MemoryStream
    try { $net.CopyTo($ms) } finally { $net.Dispose() }
    if ($ms.Length -eq 0 -or $ms.Length -gt 8MB) { return $null }
    [Convert]::ToBase64String($ms.ToArray())
}

$session = $null; $trackKey = $null; $age = 0; $lastCover = $null; $hadMedia = $true; $lastError = ''
function Update-Media {
    $script:session = Get-Session
    if ($null -eq $session) {
        if ($script:hadMedia) { $script:hadMedia = $false; $script:trackKey = $null; $script:lastCover = $null; Send 'media' $null }
        return
    }
    $p = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info = $session.GetPlaybackInfo(); $t = $session.GetTimelineProperties()
    $playing = "$($info.PlaybackStatus)" -eq 'Playing'
    $dur = ($t.EndTime - $t.StartTime).TotalSeconds
    $pos = ($t.Position - $t.StartTime).TotalSeconds
    if ($playing -and $dur -gt 0) {
        $drift = ([DateTimeOffset]::Now - $t.LastUpdatedTime).TotalSeconds
        if ($drift -gt 0 -and $drift -lt $dur) { $pos += $drift }
    }
    $script:hadMedia = $true
    $key = "$($session.SourceAppUserModelId)|$($p.Title)|$($p.Artist)"
    Send 'media' @{
        key = $key; title = "$($p.Title)"; artist = "$($p.Artist)"; app = "$($session.SourceAppUserModelId)"; playing = $playing
        pos = [Math]::Round([Math]::Min($pos, [Math]::Max($dur, 0)), 2); dur = [Math]::Round([Math]::Max($dur, 0), 2)
        canSeek = [bool]$info.Controls.IsPlaybackPositionEnabled; canNext = [bool]$info.Controls.IsNextEnabled; canPrev = [bool]$info.Controls.IsPreviousEnabled
    }
    if ($key -ne $script:trackKey) { $script:trackKey = $key; $script:age = 0 } else { $script:age++ }
    # Kapak resmi basliktan sonra gelebiliyor; birkac kez bak
    if ($script:age -in 0, 1, 3, 6, 12) {
        $cover = $null
        try { $cover = Get-Cover $p } catch { Send 'log' ("kapak: " + $_) }
        if ($cover -ne $script:lastCover -or $script:age -eq 0) { $script:lastCover = $cover; Send 'cover' @{ key = $key; img = $cover } }
    }
}

# Az once atilan dosyayi cop kovasindan eski yerine dondur
function Restore-Item2([string]$path) {
    $dir = [IO.Path]::GetDirectoryName($path); $full = [IO.Path]::GetFileName($path)
    $stem = [IO.Path]::GetFileNameWithoutExtension($path)
    $best = $null; $bestDate = [DateTime]::MinValue
    foreach ($i in (New-Object -ComObject Shell.Application).Namespace(10).Items()) {
        if ($i.Name -ne $full -and $i.Name -ne $stem) { continue }
        if ("$($i.ExtendedProperty('System.Recycle.DeletedFrom'))" -ne $dir) { continue }
        if ([IO.Path]::GetExtension($i.Path) -ne [IO.Path]::GetExtension($path)) { continue }
        $d = $i.ExtendedProperty('System.Recycle.DateDeleted')
        if ($null -eq $best -or $d -gt $bestDate) { $best = $i; if ($d) { $bestDate = $d } }
    }
    if ($null -eq $best) { return $false }
    $best.InvokeVerb('undelete')
    for ($n = 0; $n -lt 20; $n++) { if (Test-Path -LiteralPath $path) { return $true }; Start-Sleep -Milliseconds 100 }
    $false
}

$iconsShown = $true; $lastFg = ''; $nextFg = 0; $nextBin = 0; $lastBin = -2; $dragSeen = 0; $dragOn = $false
$clock = [Diagnostics.Stopwatch]::StartNew(); $nextMedia = 0; $nextDesk = 0
$read = $in.ReadLineAsync()
try {
    while ($true) {
        if ($read.Wait(70)) {
            $line = $read.Result
            if ($null -eq $line) { break }
            $read = $in.ReadLineAsync()
            $a = $line.Split("`t")
            try {
                switch ($a[0]) {
                    'icon' {
                        $png = $null
                        try { $png = [DPNative]::Icon($a[2], 192) } catch { Send 'log' ("simge: " + $a[2] + " " + $_) }
                        Send 'icon' $png $a[1]
                    }
                    'bin' { $nextBin = 0 }
                    'shellop' { [DPNative]::ShellOp($a[1], $a[2], $a[3]) }
                    'runas' { [DPNative]::RunAs($a[1]) }
                    'props' { [DPNative]::Properties($a[1]) }
                    'setclip' {
                        $files = New-Object System.Collections.Specialized.StringCollection
                        [void]$files.Add($a[1])
                        [System.Windows.Clipboard]::SetFileDropList($files)
                    }
                    'emptybin' { [DPNative]::EmptyBin() }
                    'restore' {
                        $ok = $false
                        try { $ok = [bool](Restore-Item2 $a[1]) } catch { Send 'log' ("geri al: " + $_) }
                        Send 'restored' $ok
                    }
                    'clipfiles' {
                        $list = @()
                        try { if ([System.Windows.Clipboard]::ContainsFileDropList()) { $list = @([System.Windows.Clipboard]::GetFileDropList() | ForEach-Object { "$_" }) } } catch { }
                        Send 'clipfiles' $list
                    }
                    'desktop' { $iconsShown = $a[1] -eq '1'; [DPNative]::DesktopIcons($iconsShown) }
                    'toggle' { if ($session) { [void]$session.TryTogglePlayPauseAsync() } else { [DPNative]::MediaKey(0xB3) }; $nextMedia = $clock.ElapsedMilliseconds + 150 }
                    'next' { if ($session) { [void]$session.TrySkipNextAsync() } else { [DPNative]::MediaKey(0xB0) }; $nextMedia = $clock.ElapsedMilliseconds + 250 }
                    'prev' { if ($session) { [void]$session.TrySkipPreviousAsync() } else { [DPNative]::MediaKey(0xB1) }; $nextMedia = $clock.ElapsedMilliseconds + 250 }
                    'seek' { if ($session) { [void]$session.TryChangePlaybackPositionAsync([long]$a[1] * 10000) }; $nextMedia = $clock.ElapsedMilliseconds + 400 }
                }
            } catch { Send 'log' ("komut " + $a[0] + ": " + $_) }
        }
        $now = $clock.ElapsedMilliseconds
        $r = [DPNative]::Result(); if ($r -ge 0) { Send 'shellop' ($r -eq 1) }
        if ([DPNative]::FileDrag()) { $dragSeen++ } else { $dragSeen = 0 }
        if (($dragSeen -ge 2) -ne $dragOn) { $dragOn = -not $dragOn; Send 'drag' $dragOn }
        if ($now -ge $nextFg) {
            $nextFg = $now + 180
            $fg = [DPNative]::Foreground($OwnerPid)
            if ($fg -and $fg -ne $lastFg) { $lastFg = $fg; Send 'fg' $fg }
        }
        if ($now -ge $nextBin) {
            $nextBin = $now + 3000
            $n = [DPNative]::BinCount()
            if ($n -ne $lastBin) { $lastBin = $n; Send 'bin' $n }
        }
        if ($now -ge $nextMedia) {
            $nextMedia = $now + 900
            try { Update-Media } catch { if ("$_" -ne $lastError) { $lastError = "$_"; Send 'log' ("medya: " + $_) } }
        }
        if ($now -ge $nextDesk) { $nextDesk = $now + 3000; if (-not $iconsShown) { [DPNative]::DesktopIcons($false) } }
    }
} finally { [DPNative]::DesktopIcons($true) }
