param([int]$OwnerPid = 0)
# Dynamic Piece yardimcisi: calan medya, simgeler, on plandaki pencere, masaustu simgeleri.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$out = [System.IO.TextWriter]::Synchronized($out)   # olcum is parcacigi da yazar
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
function Send($type, $data, $id) {
    $o = @{ type = $type; data = $data }
    if ($null -ne $id) { $o.id = $id }
    $out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 4))
}

Add-Type -AssemblyName PresentationCore, WindowsBase, System.Xaml, System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies PresentationCore, WindowsBase, System.Xaml, System.Drawing -TypeDefinition @'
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
        shellUi = Array.IndexOf(shellWindows, c) >= 0;
        if (c == "Progman" || c == "WorkerW") return "desktop";
        if (IsIconic(h) || shellUi) return AnyApp(ownerPid);
        if (h != gameWin) { gameWin = h; gameIs = IsGame(NameOrPath(pid)); note = Describe(h, pid); }
        if (gameIs) return "full"; // pencereli ya da kenarliksiz da olsa oyun oyundur
        IntPtr mon = MonitorFromWindow(h, 2);
        if (mon != MonitorFromWindow(IntPtr.Zero, 1)) return AnyApp(ownerPid); // baska ekran
        RECT r; GetWindowRect(h, out r);
        var mi = new MONITORINFO(); mi.size = Marshal.SizeOf(typeof(MONITORINFO));
        GetMonitorInfo(mon, ref mi);
        bool covers = r.l <= mi.mon.l && r.t <= mi.mon.t && r.r >= mi.mon.r && r.b >= mi.mon.b;
        bool caption = (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
        if (covers && (!caption || !IsZoomed(h))) return "full";
        return "app";
    }

    // Windows'un kendi cubugu, Baslat'i, bildirim alani ve acilir pencereleri
    static readonly string[] shellWindows = { "Shell_TrayWnd", "XamlExplorerHostIslandWindow", "Windows.UI.Core.CoreWindow", "MultitaskingViewFrame", "ForegroundStaging", "NotifyIconOverflowWindow", "TopLevelWindowForOverflowXamlIsland", "ControlCenterWindow", "TaskListThumbnailWnd" };
    static bool shellUi; public static bool ShellUi() { return shellUi; }

    // --- Windows tusu: tek basina basilip birakilirsa DP'nin Baslat'i acilir. Win+E gibi kisayollara dokunulmaz.
    // Kanca oyunda ve tam ekranda tamamen kaldirilir; basilan tuslar hicbir yere yazilmaz.
    static uint keyThread; static HookProc keyProc; static bool winDown, winAlone;
    public static void WinKey(bool on, int ownerPid)
    {
        if (!on) { uint id = keyThread; keyThread = 0; if (id != 0) PostThreadMessage(id, 0x0012, IntPtr.Zero, IntPtr.Zero); return; }
        if (keyThread != 0) return;
        owner = (uint)ownerPid; winDown = winAlone = false;
        var ready = new System.Threading.ManualResetEvent(false);
        var t = new System.Threading.Thread(delegate()
        {
            MSG m; PeekMessage(out m, IntPtr.Zero, 0, 0, 0); keyThread = GetCurrentThreadId();
            keyProc = OnKey; IntPtr h = SetWindowsHookEx(13, keyProc, GetModuleHandle(null), 0); ready.Set();
            while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
            if (h != IntPtr.Zero) UnhookWindowsHookEx(h);
        });
        t.IsBackground = true; t.Priority = System.Threading.ThreadPriority.Highest; t.Start(); ready.WaitOne(1000);
    }
    static bool Down(int k) { return (GetAsyncKeyState(k) & 0x8000) != 0; }
    static IntPtr OnKey(int code, IntPtr w, IntPtr l)
    {
        if (code >= 0 && (Marshal.ReadInt32(l, 8) & 0x10) == 0) // yapay tuslari sayma
        {
            int k = Marshal.ReadInt32(l, 0), msg = w.ToInt32(); bool win = k == 0x5B || k == 0x5C, press = msg == 0x0100 || msg == 0x0104;
            if (press && win) { if (!winDown || !Down(k)) { winDown = true; winAlone = !Down(0x10) && !Down(0x11) && !Down(0x12); } }
            else if (press) { winAlone = false; if (k == 0x53 && Down(0x10) && (Down(0x5B) || Down(0x5C))) snapKey = Environment.TickCount; }
            else if (win && winDown)
            {
                winDown = false;
                if (winAlone)
                {
                    // Araya bos bir tus girince Windows kendi Baslat'ini acmaz
                    keybd_event(0xE8, 0, 0, UIntPtr.Zero); keybd_event(0xE8, 0, 2, UIntPtr.Zero); keybd_event((byte)k, 0, 3, UIntPtr.Zero);
                    System.Threading.ThreadPool.QueueUserWorkItem(delegate { AllowSetForegroundWindow(owner); Out.WriteLine("{\"type\":\"winkey\",\"data\":true}"); });
                    return new IntPtr(1);
                }
            }
        }
        return CallNextHookEx(IntPtr.Zero, code, w, l);
    }
    public static void Hot(string name)
    {
        byte[] k = name == "tasks" ? new byte[] { 0x5B, 0x09 } : name == "desk" ? new byte[] { 0x5B, 0x44 } : name == "notif" ? new byte[] { 0x5B, 0x41 } : name == "lang" ? new byte[] { 0x5B, 0x20 } : name == "snip" ? new byte[] { 0x5B, 0x10, 0x53 } : null;
        if (k == null) return; foreach (byte b in k) keybd_event(b, 0, b == 0x5B ? 1u : 0u, UIntPtr.Zero); Array.Reverse(k); foreach (byte b in k) keybd_event(b, 0, b == 0x5B ? 3u : 2u, UIntPtr.Zero);
    }
    // Dock paneli acikken disariya tiklandigini haber ver
    static volatile bool presses;
    public static void WatchPress(bool on)
    {
        if (on == presses) return; presses = on; if (!on) return;
        var t = new System.Threading.Thread(delegate() { bool was = true; while (presses) { bool now = Buttons(); if (now && !was) Out.WriteLine("{\"type\":\"press\",\"data\":true}"); was = now; System.Threading.Thread.Sleep(25); } });
        t.IsBackground = true; t.Start();
    }
    // Camin arkasi: birincil ekranin istenen parcasinin tek karesi (bellekte kalir)
    public static void Behind(int id, double fx, double fy, double fw, double fh)
    {
        System.Threading.ThreadPool.QueueUserWorkItem(delegate
        {
            string s = "null";
            try
            {
                int W = GetSystemMetrics(0), H = GetSystemMetrics(1), w = Math.Max(1, (int)Math.Round(fw * W)), h = Math.Max(1, (int)Math.Round(fh * H));
                using (var b = new System.Drawing.Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
                {
                    using (var g = System.Drawing.Graphics.FromImage(b)) g.CopyFromScreen((int)Math.Round(fx * W), (int)Math.Round(fy * H), 0, 0, new System.Drawing.Size(w, h));
                    using (var m = new MemoryStream())
                    {
                        System.Drawing.Imaging.ImageCodecInfo jpg = null; foreach (var c in System.Drawing.Imaging.ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpg = c;
                        var p = new System.Drawing.Imaging.EncoderParameters(1); p.Param[0] = new System.Drawing.Imaging.EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
                        b.Save(m, jpg, p); s = "\"" + Convert.ToBase64String(m.ToArray()) + "\"";
                    }
                }
            }
            catch (Exception) { }
            Out.WriteLine("{\"type\":\"behind\",\"id\":" + id + ",\"data\":" + s + "}");
        });
    }
    public static void Lock() { LockWorkStation(); }
    public static void Sleep() { var t = new System.Threading.Thread(delegate() { SetSuspendState(false, false, false); }); t.IsBackground = true; t.Start(); }

    static IntPtr gameWin; static bool gameIs; static string note = "";
    // Hile korumasi yolu gizlerse islem listesindeki ad kullanilir
    static string NameOrPath(uint pid)
    {
        string p = ExePath(pid); if (p != "") return p;
        try { using (var x = System.Diagnostics.Process.GetProcessById((int)pid)) return x.ProcessName + ".exe"; } catch (Exception) { return ""; }
    }
    // Gunluk icin: one gelen buyuk pencere nasil gorunuyor (baslik yazilmaz)
    static string Describe(IntPtr h, uint pid)
    {
        RECT r; GetWindowRect(h, out r); var mi = new MONITORINFO(); mi.size = Marshal.SizeOf(typeof(MONITORINFO)); GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
        long area = (long)(r.r - r.l) * (r.b - r.t), all = (long)(mi.mon.r - mi.mon.l) * (mi.mon.b - mi.mon.t); if (!gameIs && area * 10 < all * 9) return "";
        var c = new StringBuilder(64); GetClassName(h, c, 64);
        return Path.GetFileName(NameOrPath(pid).Replace('\\', '/')) + " sinif=" + c + " stil=" + GetWindowLong(h, -16).ToString("X") + " pencere=" + r.l + "," + r.t + "," + r.r + "," + r.b + " ekran=" + mi.mon.l + "," + mi.mon.t + "," + mi.mon.r + "," + mi.mon.b + " oyun=" + gameIs;
    }
    public static string Note() { string n = note; note = ""; return n; }
    public static bool IsGame(string path)
    {
        string p = (path ?? "").ToLowerInvariant(), n = Path.GetFileNameWithoutExtension(p.Replace('\\', '/'));
        if (n == "" || n.Contains("launcher") || n.Contains("crash") || n.StartsWith("unins") || n.StartsWith("riotclient") || n == "epicwebhelper" || n == "wallpaper32" || n == "wallpaper64" || n == "ui32" || n == "soundpad" || n == "obs64") return false;
        if (n == "robloxplayerbeta" || n == "javaw" || n == "cs2" || n == "minecraft.windows" || n.EndsWith("-win64-shipping") || n.EndsWith("-wingdk-shipping")) return true;
        foreach (string d in new string[] { "\\steamapps\\common\\", "\\riot games\\", "\\epic games\\", "\\xboxgames\\", "\\gog galaxy\\games\\", "\\gog games\\", "\\ea games\\", "\\ubisoft game launcher\\games\\", "\\rockstar games\\" }) if (p.Contains(d)) return true;
        return false;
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
        if (!Buttons()) { held = false; heldFile = false; return false; }
        if (held) return heldFile; // tus birakilana kadar ayni surukleme
        IntPtr img = FindWindow("SysDragImage", null);
        if (img == IntPtr.Zero || !IsWindowVisible(img)) return false;
        held = true;
        var name = new StringBuilder(64); GetClassName(GetForegroundWindow(), name, 64);
        string c = name.ToString();
        heldFile = c == "CabinetWClass" || c == "ExploreWClass" || c == "Progman" || c == "WorkerW" || c == "#32770";
        return heldFile;
    }
    static bool held, heldFile;
    public static bool Held() { return held; }
    public static bool Buttons() { return ((GetAsyncKeyState(1) | GetAsyncKeyState(2)) & 0x8000) != 0; }

    // Surukleme surerken Dynamic Piece ustundeki sag tik: Windows gorurse suruklemeyi iptal eder,
    // o yuzden yakalanip tiklama olarak bildirilir. Kanca yalnizca surukleme boyunca vardir.
    static uint owner, hookThread; static int clicks; static bool eatUp; static HookProc proc;
    public static int Clicks() { return System.Threading.Interlocked.Exchange(ref clicks, 0); }
    public static void Hook(bool on, int ownerPid)
    {
        if (!on) { uint id = hookThread; hookThread = 0; if (id != 0) PostThreadMessage(id, 0x0012, IntPtr.Zero, IntPtr.Zero); return; }
        if (hookThread != 0) return;
        owner = (uint)ownerPid; clicks = 0; eatUp = false;
        var ready = new System.Threading.ManualResetEvent(false);
        var t = new System.Threading.Thread(delegate()
        {
            MSG m; PeekMessage(out m, IntPtr.Zero, 0, 0, 0); hookThread = GetCurrentThreadId();
            proc = OnMouse; IntPtr h = SetWindowsHookEx(14, proc, GetModuleHandle(null), 0); ready.Set();
            while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }
            if (h != IntPtr.Zero) UnhookWindowsHookEx(h);
        });
        t.IsBackground = true; t.Start(); ready.WaitOne(1000);
    }
    static IntPtr OnMouse(int code, IntPtr w, IntPtr l)
    {
        if (code >= 0)
        {
            int msg = w.ToInt32();
            if (msg == 0x0205 && eatUp) { eatUp = false; return new IntPtr(1); }
            if (msg == 0x0204 && (GetAsyncKeyState(1) & 0x8000) != 0)
            {
                var pt = (POINT)Marshal.PtrToStructure(l, typeof(POINT)); uint pid;
                GetWindowThreadProcessId(WindowFromPoint(pt), out pid);
                if (pid == owner) { eatUp = true; System.Threading.Interlocked.Increment(ref clicks); return new IntPtr(1); }
            }
        }
        return CallNextHookEx(IntPtr.Zero, code, w, l);
    }

    // --- Ekran goruntusu: panoya yeni bir resim dustu ve onu bir ekran goruntusu araci koydu ---
    static uint clipSeq; static bool clipInit; static int snapKey = int.MinValue / 2; static string shotNote = "";
    public static string ShotNote() { string n = shotNote; shotNote = ""; return n; }
    // Ekran goruntusu tusuna basildi (PrtScn ya da Win+Shift+S): bir dakika icinde panoya dusen resim ekran goruntusudur
    static bool Snapped() { return unchecked((uint)(Environment.TickCount - snapKey)) < 60000; }
    public static bool NewShot(int ownerPid)
    {
        if ((GetAsyncKeyState(0x2C) & 0x8001) != 0) snapKey = Environment.TickCount;
        uint s = GetClipboardSequenceNumber();
        if (!clipInit) { clipInit = true; clipSeq = s; return false; }
        if (s == clipSeq) return false;
        clipSeq = s;
        if (!IsClipboardFormatAvailable(2) && !IsClipboardFormatAvailable(8) && !IsClipboardFormatAvailable(17) && !IsClipboardFormatAvailable(RegisterClipboardFormat("PNG"))) return false;
        uint pid = 0; IntPtr o = GetClipboardOwner(); if (o != IntPtr.Zero) GetWindowThreadProcessId(o, out pid);
        if (pid == (uint)ownerPid) return false;
        string n = pid == 0 ? "" : (Path.GetFileNameWithoutExtension(NameOrPath(pid)) ?? "").ToLowerInvariant();
        bool html = IsClipboardFormatAvailable(RegisterClipboardFormat("HTML Format")), key = Snapped(), ok = key && !html;
        foreach (string k in new string[] { "snippingtool", "screenclippinghost", "screensketch", "shellexperiencehost", "sharex", "lightshot", "greenshot", "gamebar", "nvidia overlay" }) if (n == k) ok = true;
        if (!html) foreach (string k in new string[] { "", "explorer", "svchost", "runtimebroker", "applicationframehost", "textinputhost", "dwm", "csrss", "searchapp", "startmenuexperiencehost", "backgroundtaskhost", "sihost" }) if (n == k) ok = true;
        shotNote = "panoda resim: sahip=" + n + " tus=" + key + " html=" + html + " kabul=" + ok; if (ok) snapKey = Environment.TickCount - 70000;
        return ok;
    }

    static string ExePath(uint pid)
    {
        IntPtr p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return "";
        try { var b = new StringBuilder(1024); int n = 1024; return QueryFullProcessImageName(p, 0, b, ref n) ? b.ToString() : ""; }
        finally { CloseHandle(p); }
    }

    // --- Ses: ana duzey ve uygulama uygulama karistirici ---
    static Guid none = Guid.Empty;
    static object Activate(Type t)
    {
        IMMDevice d; ((IMMDeviceEnumerator)new MMDeviceEnumerator()).GetDefaultAudioEndpoint(0, 1, out d);
        Guid id = t.GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, IntPtr.Zero, out o)); return o;
    }
    public static double[] Master()
    {
        var v = (IAudioEndpointVolume)Activate(typeof(IAudioEndpointVolume)); float f; bool m; v.GetMasterVolumeLevelScalar(out f); v.GetMute(out m);
        return new double[] { Math.Round(f, 3), m ? 1 : 0 };
    }
    static System.Collections.Generic.List<object[]> Sessions()
    {
        var list = new System.Collections.Generic.List<object[]>();
        IAudioSessionEnumerator e; ((IAudioSessionManager2)Activate(typeof(IAudioSessionManager2))).GetSessionEnumerator(out e);
        int n; e.GetCount(out n);
        for (int i = 0; i < n; i++)
        {
            object o; e.GetSession(i, out o); var c = o as IAudioSessionControl2; var v = o as ISimpleAudioVolume; if (c == null || v == null) continue;
            int state; c.GetState(out state); if (state == 2) continue;
            uint pid; c.GetProcessId(out pid);
            string path = c.IsSystemSoundsSession() == 0 ? "system" : ExePath(pid);
            if (path != "") list.Add(new object[] { path, v, state });
        }
        return list;
    }
    // Her satir: yol, ad, duzey, sessiz, su an caliyor
    public static string[][] Mixer()
    {
        var seen = new System.Collections.Generic.Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        foreach (object[] s in Sessions())
        {
            string path = (string)s[0]; if (string.Equals(Path.GetFileName(path), "Dynamic Piece.exe", StringComparison.OrdinalIgnoreCase)) continue;
            string[] row; bool active = (int)s[2] == 1;
            if (seen.TryGetValue(path, out row)) { if (active) row[4] = "1"; continue; }
            float f; bool m; var v = (ISimpleAudioVolume)s[1]; v.GetMasterVolume(out f); v.GetMute(out m);
            string name = "";
            if (path == "system") name = "Sistem sesleri";
            else { try { name = System.Diagnostics.FileVersionInfo.GetVersionInfo(path).FileDescription; } catch (Exception) { } if (string.IsNullOrWhiteSpace(name)) name = Path.GetFileNameWithoutExtension(path); }
            seen[path] = new string[] { path, name.Trim(), f.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture), m ? "1" : "0", active ? "1" : "0" };
        }
        var r = new string[seen.Count][]; seen.Values.CopyTo(r, 0); return r;
    }
    public static void SetVolume(string id, double value, int mute)
    {
        float f = (float)Math.Max(0, Math.Min(1, value));
        if (id == "master") { var v = (IAudioEndpointVolume)Activate(typeof(IAudioEndpointVolume)); if (value >= 0) v.SetMasterVolumeLevelScalar(f, ref none); if (mute >= 0) v.SetMute(mute == 1, ref none); return; }
        foreach (object[] s in Sessions())
            if (string.Equals((string)s[0], id, StringComparison.OrdinalIgnoreCase)) { var v = (ISimpleAudioVolume)s[1]; if (value >= 0) v.SetMasterVolume(f, ref none); if (mute >= 0) v.SetMute(mute == 1, ref none); }
    }

    // --- Dock: gorev cubugunda gorunecek pencereler ---
    static readonly System.Collections.Generic.Dictionary<string, string> names = new System.Collections.Generic.Dictionary<string, string>();
    static IntPtr lastApp;
    // Her satir: pencere, baslik, program yolu, paket kimligi, ad, onde mi, simge durumunda mi
    public static string[][] Windows(int ownerPid)
    {
        var list = new System.Collections.Generic.List<string[]>();
        IntPtr fg = GetForegroundWindow(); uint fp; GetWindowThreadProcessId(fg, out fp); if (fp != (uint)ownerPid) lastApp = fg;
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            int ex = GetWindowLong(h, -20); bool force = (ex & 0x00040000) != 0;
            if ((ex & 0x00000080) != 0 || ((ex & 0x08000000) != 0 && !force) || (GetWindow(h, 4) != IntPtr.Zero && !force)) return true;
            int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            uint pid; GetWindowThreadProcessId(h, out pid); if (pid == (uint)ownerPid) return true;
            int n = GetWindowTextLength(h); if (n == 0) return true;
            var t = new StringBuilder(n + 1); GetWindowText(h, t, n + 1);
            string path = ExePath(pid); if (path == "") return true;
            string file = Path.GetFileName(path).ToLowerInvariant(), id = "";
            if (file == "applicationframehost.exe") { id = WindowAppId(h); if (id == "") return true; }
            else if (path.IndexOf("\\WindowsApps\\", StringComparison.OrdinalIgnoreCase) >= 0) id = ProcessAppId(pid);
            if (file == "textinputhost.exe" || file == "shellexperiencehost.exe" || file == "startmenuexperiencehost.exe" || file == "searchhost.exe") return true;
            string name;
            if (!names.TryGetValue(id + path, out name))
            {
                name = file == "applicationframehost.exe" ? t.ToString() : "";
                if (name == "") try { name = System.Diagnostics.FileVersionInfo.GetVersionInfo(path).FileDescription; } catch (Exception) { }
                if (string.IsNullOrWhiteSpace(name)) name = Path.GetFileNameWithoutExtension(path);
                names[id + path] = name = name.Trim();
            }
            list.Add(new string[] { h.ToInt64().ToString(), t.ToString(), path, id, name, h == lastApp ? "1" : "0", IsIconic(h) ? "1" : "0" });
            return true;
        }, IntPtr.Zero);
        list.Sort(delegate(string[] a, string[] b) { return long.Parse(a[0]).CompareTo(long.Parse(b[0])); }); // sira her bakista degismesin
        return list.ToArray();
    }
    static string ProcessAppId(uint pid)
    {
        IntPtr p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return "";
        try { uint n = 256; var b = new StringBuilder(256); return GetApplicationUserModelId(p, ref n, b) == 0 ? b.ToString() : ""; } finally { CloseHandle(p); }
    }
    static string WindowAppId(IntPtr h)
    {
        Guid iid = typeof(IPropertyStore).GUID; IPropertyStore s; if (SHGetPropertyStoreForWindow(h, ref iid, out s) != 0 || s == null) return "";
        var k = new PROPKEY(); k.id = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); k.pid = 5; PROPVAR v;
        try { if (s.GetValue(ref k, out v) != 0) return ""; string r = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : ""; PropVariantClear(ref v); return r ?? ""; } finally { Marshal.ReleaseComObject(s); }
    }
    public static void Focus(long handle)
    {
        var h = new IntPtr(handle); if (!IsWindow(h)) return; if (IsIconic(h)) ShowWindowAsync(h, 9);
        keybd_event(0xE8, 0, 0, UIntPtr.Zero); keybd_event(0xE8, 0, 2, UIntPtr.Zero); // bos tus: Windows one getirmeye izin versin
        if (!SetForegroundWindow(h) || GetForegroundWindow() != h)
        {
            uint x; uint a = GetWindowThreadProcessId(GetForegroundWindow(), out x), me = GetCurrentThreadId();
            AttachThreadInput(me, a, true); BringWindowToTop(h); SetForegroundWindow(h); AttachThreadInput(me, a, false);
        }
    }
    public static void Minimize(long handle) { ShowWindowAsync(new IntPtr(handle), 6); }
    public static void Close(long handle) { PostMessage(new IntPtr(handle), 0x0010, IntPtr.Zero, IntPtr.Zero); } // kibar kapatma: kaydetme sorusu cikar
    public static void Taskbar(bool show) { IntPtr t = FindWindow("Shell_TrayWnd", null); if (t != IntPtr.Zero && IsWindowVisible(t) != show) ShowWindow(t, show ? 5 : 0); }

    // ================= Oyun modu =================
    // Oyunun kendi islemine hic dokunulmaz; yalnizca arka plandaki bilinen programlar yavaslatilir.
    public static TextWriter Out;
    static readonly string[] notGames = { "chrome", "msedge", "firefox", "opera", "opera_gx", "brave", "vivaldi", "vlc", "mpc-hc64", "mpc-be64", "potplayermini64", "powerpnt", "explorer", "applicationframehost", "video.ui", "microsoft.media.player", "obs64", "spotify", "netflix", "mstsc", "acrobat", "photos", "electron", "lockapp", "logonui" };
    static readonly string[] quiet = { "chrome", "msedge", "msedgewebview2", "firefox", "opera", "opera_gx", "brave", "vivaldi", "whatsapp", "whatsapp.root", "telegram", "ms-teams", "teams", "slack", "onedrive", "googledrivefs", "dropbox", "notion", "code", "claude", "epicgameslauncher", "epicwebhelper", "steamwebhelper", "galaxyclient", "galaxyclient helper", "curseforge", "modrinth app", "adobe desktop service", "creative cloud", "ccxprocess" };
    public static string GameExe()
    {
        uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); string p = NameOrPath(pid); if (p == "") return "?";
        string n = Path.GetFileNameWithoutExtension(p).ToLowerInvariant(); return Array.IndexOf(notGames, n) >= 0 ? null : n;
    }
    static readonly System.Collections.Generic.Dictionary<int, uint> slowed = new System.Collections.Generic.Dictionary<int, uint>();
    static void Eco(IntPtr p, bool on) { var t = new THROTTLE { v = 1, control = on ? 1u : 0u, state = on ? 1u : 0u }; SetProcessInformation(p, 4, ref t, 12); }
    public static int Calm(bool on, string game)
    {
        var audible = new System.Collections.Generic.HashSet<string>();
        if (on) try { foreach (object[] s in Sessions()) if ((int)s[2] == 1) audible.Add(Path.GetFileNameWithoutExtension((string)s[0]).ToLowerInvariant()); } catch (Exception) { }
        foreach (int id in new System.Collections.Generic.List<int>(slowed.Keys))
        {
            string n = Path.GetFileNameWithoutExtension(ExePath((uint)id)).ToLowerInvariant();
            if (on && n != "" && !audible.Contains(n)) continue;
            if (Array.IndexOf(quiet, n) >= 0) { IntPtr h = OpenProcess(0x1200, false, (uint)id); if (h != IntPtr.Zero) { SetPriorityClass(h, slowed[id]); Eco(h, false); CloseHandle(h); } }
            slowed.Remove(id);
        }
        if (!on) return 0;
        foreach (var p in System.Diagnostics.Process.GetProcesses())
        {
            string n; int id; try { n = p.ProcessName.ToLowerInvariant(); id = p.Id; } catch (Exception) { continue; } finally { p.Dispose(); }
            if (n == game || slowed.ContainsKey(id) || audible.Contains(n) || Array.IndexOf(quiet, n) < 0) continue; // ses calan program yavaslatilmaz
            IntPtr h = OpenProcess(0x1200, false, (uint)id); if (h == IntPtr.Zero) continue;
            uint was = GetPriorityClass(h); if (was == 0x20 && SetPriorityClass(h, 0x4000)) { Eco(h, true); slowed[id] = was; } CloseHandle(h);
        }
        return slowed.Count;
    }
    // Guc plani: yalnizca prize takiliyken yuksek performans; onceki plan geri verilir
    public static string PowerHigh()
    {
        POWER s; if (!GetSystemPowerStatus(out s) || s.ac != 1) return "";
        IntPtr g; if (PowerGetActiveScheme(IntPtr.Zero, out g) != 0) return ""; var was = (Guid)Marshal.PtrToStructure(g, typeof(Guid)); LocalFree(g);
        var high = new Guid("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c"); var best = new Guid("e9a42b02-d5df-448d-aa00-03f14749eb61");
        if (was == high || was == best) return ""; return PowerSetActiveScheme(IntPtr.Zero, ref high) == 0 ? was.ToString() : "";
    }
    public static void PowerBack(string guid) { Guid g; if (Guid.TryParse(guid, out g)) PowerSetActiveScheme(IntPtr.Zero, ref g); }

    // Sag Ctrl: kisa basis paneli, basili tutma muzigi acar kapatir. Tus oyuna da aynen gider.
    static volatile bool watch;
    public static void WatchKey(bool on)
    {
        if (on == watch) return; watch = on; if (!on) return;
        var t = new System.Threading.Thread(delegate()
        {
            bool down = false, sent = false; int seen = -1; var c = new System.Diagnostics.Stopwatch();
            while (watch)
            {
                bool now = (GetAsyncKeyState(0xA3) & 0x8000) != 0;
                if (now && !down) { sent = false; c.Restart(); }
                else if (now && !sent && c.ElapsedMilliseconds > 550) { sent = true; Out.WriteLine("{\"type\":\"rctrl\",\"data\":\"hold\"}"); }
                else if (!now && down && !sent) Out.WriteLine("{\"type\":\"rctrl\",\"data\":\"tap\"}");
                down = now;
                var ci = new CURSOR(); ci.size = Marshal.SizeOf(typeof(CURSOR)); int vis = GetCursorInfo(ref ci) && (ci.flags & 1) != 0 ? 1 : 0; // oyun imleci gizlediyse panel tiklanamaz olur
                if (vis != seen) { seen = vis; Out.WriteLine("{\"type\":\"cursor\",\"data\":" + (vis == 1 ? "true" : "false") + "}"); }
                System.Threading.Thread.Sleep(30);
            }
        });
        t.IsBackground = true; t.Start();
    }

    // FPS: Windows'un olay izlemesi (ETW). Oyuna hicbir sey yerlestirilmez; her kare icin Windows'un yazdigi olay sayilir.
    static long session, trace; static IntPtr props; static int kDxgi, kGpu; static uint target; static RecordProc onEvent; static volatile bool counting;
    static readonly Guid Dxgi = new Guid("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9"), DxgKrnl = new Guid("802EC45A-1E99-4B83-9920-87C98277BA9D");
    static IntPtr Props() { IntPtr p = Marshal.AllocHGlobal(1024); for (int i = 0; i < 1024; i += 8) Marshal.WriteInt64(p, i, 0); Marshal.WriteInt32(p, 0, 1024); Marshal.WriteInt32(p, 40, 1); Marshal.WriteInt32(p, 44, 0x00020000); Marshal.WriteInt32(p, 48, 16); Marshal.WriteInt32(p, 52, 4); Marshal.WriteInt32(p, 56, 16); Marshal.WriteInt32(p, 64, 0x100); Marshal.WriteInt32(p, 68, 1); Marshal.WriteInt32(p, 116, 120); return p; }
    static void OnEvent(IntPtr r)
    {
        if ((uint)Marshal.ReadInt32(r, 12) != target) return; int id = (ushort)Marshal.ReadInt16(r, 40), first = Marshal.ReadInt32(r, 24);
        if (first == unchecked((int)0xCA11C036)) { if (id == 42 || id == 55) System.Threading.Interlocked.Increment(ref kDxgi); }
        else if (first == unchecked((int)0x802EC45A) && id == 184) System.Threading.Interlocked.Increment(ref kGpu);
    }
    static int Enable(Guid g, ulong keys, ushort[] ids)
    {
        IntPtr f = Marshal.AllocHGlobal(4 + ids.Length * 2), d = Marshal.AllocHGlobal(16), e = Marshal.AllocHGlobal(48); // yalnizca kare olaylari gelsin
        Marshal.WriteByte(f, 0, 1); Marshal.WriteByte(f, 1, 0); Marshal.WriteInt16(f, 2, (short)ids.Length); for (int i = 0; i < ids.Length; i++) Marshal.WriteInt16(f, 4 + i * 2, (short)ids[i]);
        Marshal.WriteInt64(d, 0, f.ToInt64()); Marshal.WriteInt32(d, 8, 4 + ids.Length * 2); Marshal.WriteInt32(d, 12, unchecked((int)0x80000200));
        for (int i = 0; i < 48; i += 8) Marshal.WriteInt64(e, i, 0); Marshal.WriteInt32(e, 0, 2); Marshal.WriteInt64(e, 32, d.ToInt64()); Marshal.WriteInt32(e, 40, 1);
        int r = EnableTraceEx2(session, ref g, 1, 4, keys, 0, 0, e); Marshal.FreeHGlobal(e); Marshal.FreeHGlobal(d); Marshal.FreeHGlobal(f); return r;
    }
    public static int Fps(bool on)
    {
        if (!on)
        {
            counting = false; if (session == 0) return 0; IntPtr q = Props(); ControlTrace(session, null, q, 1); Marshal.FreeHGlobal(q); if (trace != 0) CloseTrace(trace); session = trace = 0; return 0;
        }
        if (session != 0) return 0; const string name = "DynamicPieceFps";
        IntPtr old = Props(); ControlTrace(0, name, old, 1); Marshal.FreeHGlobal(old); // yarim kalmis oturum
        props = Props(); int r = StartTrace(out session, name, props); Marshal.FreeHGlobal(props); if (r != 0) { session = 0; return r; }
        int a = Enable(Dxgi, 0, new ushort[] { 42, 55 }), b = Enable(DxgKrnl, 0x8000000, new ushort[] { 184 }); if (a != 0 && b != 0) { Fps(false); return a; }
        onEvent = OnEvent; IntPtr log = Marshal.AllocHGlobal(448), nm = Marshal.StringToHGlobalUni(name); for (int i = 0; i < 448; i += 8) Marshal.WriteInt64(log, i, 0);
        Marshal.WriteIntPtr(log, 8, nm); Marshal.WriteInt32(log, 28, 0x10000100); Marshal.WriteIntPtr(log, 424, Marshal.GetFunctionPointerForDelegate(onEvent));
        trace = OpenTrace(log); if (trace == -1) { r = Marshal.GetLastWin32Error(); trace = 0; Fps(false); return r == 0 ? 1 : r; }
        counting = true; long handle = trace;
        var run = new System.Threading.Thread(delegate() { ProcessTrace(new long[] { handle }, 1, IntPtr.Zero, IntPtr.Zero); }); run.IsBackground = true; run.Start();
        var say = new System.Threading.Thread(delegate()
        {
            var c = System.Diagnostics.Stopwatch.StartNew(); double avg = 0;
            while (counting)
            {
                System.Threading.Thread.Sleep(1000); uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); bool same = pid == target; target = pid;
                double s = c.Elapsed.TotalSeconds; c.Restart(); int x = System.Threading.Interlocked.Exchange(ref kDxgi, 0), y = System.Threading.Interlocked.Exchange(ref kGpu, 0); double f = (x > 0 ? x : y) / s; if (!same) { avg = 0; continue; }
                avg = avg == 0 || Math.Abs(f - avg) > avg * .25 ? f : avg * .5 + f * .5; Out.WriteLine("{\"type\":\"fps\",\"data\":" + (int)Math.Round(avg) + "}");
            }
        });
        say.IsBackground = true; say.Start(); return 0;
    }
    // Internet gecikmesi (oyun sunucusunun degil)
    static volatile bool pinging;
    public static void PingLoop(bool on)
    {
        if (on == pinging) return; pinging = on; if (!on) return;
        var t = new System.Threading.Thread(delegate()
        {
            using (var p = new System.Net.NetworkInformation.Ping()) while (pinging)
            {
                long ms = -1; try { var r = p.Send("1.1.1.1", 1500); if (r.Status == System.Net.NetworkInformation.IPStatus.Success) ms = r.RoundtripTime; } catch (Exception) { }
                if (pinging) Out.WriteLine("{\"type\":\"ping\",\"data\":" + ms + "}"); System.Threading.Thread.Sleep(2000);
            }
        });
        t.IsBackground = true; t.Start();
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
        // Windows renkleri saydamlikla carpilmis verir; duz renge cevrilmezse yumusak kenarlar koyu ve kirli gorunur
        bool mul = true; for (int i = 0; i < px.Length && mul; i += 4) { byte a = px[i + 3]; if (px[i] > a || px[i + 1] > a || px[i + 2] > a) mul = false; }
        if (mul)
        {
            for (int i = 0; i < px.Length; i += 4) { int a = px[i + 3]; if (a > 0 && a < 255) for (int k = 0; k < 3; k++) px[i + k] = (byte)Math.Min(255, (px[i + k] * 255 + a / 2) / a); }
            return new CroppedBitmap(BitmapSource.Create(w, h, 96, 96, PixelFormats.Bgra32, null, px, w * 4), new Int32Rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1));
        }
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
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator { void EnumAudioEndpoints(int flow, int mask, out IntPtr list); void GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        void Register(IntPtr p); void Unregister(IntPtr p); void GetChannelCount(out uint n);
        void SetMasterVolumeLevel(float db, ref Guid c); void SetMasterVolumeLevelScalar(float f, ref Guid c);
        void GetMasterVolumeLevel(out float db); void GetMasterVolumeLevelScalar(out float f);
        void SetChannelVolumeLevel(uint n, float db, ref Guid c); void SetChannelVolumeLevelScalar(uint n, float f, ref Guid c);
        void GetChannelVolumeLevel(uint n, out float db); void GetChannelVolumeLevelScalar(uint n, out float f);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); void GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
    }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 { void GetAudioSessionControl(IntPtr id, int flags, out IntPtr c); void GetSimpleAudioVolume(IntPtr id, int flags, out IntPtr v); void GetSessionEnumerator(out IAudioSessionEnumerator e); }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator { void GetCount(out int n); void GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object c); }
    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2
    {
        void GetState(out int s); void GetDisplayName(out IntPtr s); void SetDisplayName(IntPtr s, ref Guid c); void GetIconPath(out IntPtr s); void SetIconPath(IntPtr s, ref Guid c);
        void GetGroupingParam(out Guid g); void SetGroupingParam(ref Guid g, ref Guid c); void RegisterNotify(IntPtr p); void UnregisterNotify(IntPtr p);
        void GetSessionIdentifier(out IntPtr s); void GetSessionInstanceIdentifier(out IntPtr s); [PreserveSig] int GetProcessId(out uint pid); [PreserveSig] int IsSystemSoundsSession();
    }
    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume { void SetMasterVolume(float f, ref Guid c); void GetMasterVolume(out float f); void SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); void GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint pid);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern bool LockWorkStation();
    [DllImport("powrprof.dll")] static extern bool SetSuspendState(bool hibernate, bool force, bool noWake);
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardOwner();
    [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(uint f);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "RegisterClipboardFormatW")] static extern uint RegisterClipboardFormat(string n);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "QueryFullProcessImageNameW")] static extern bool QueryFullProcessImageName(IntPtr p, int f, StringBuilder s, ref int n);
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] public struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public POINT p; public uint extra; }
    delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll", SetLastError = true, EntryPoint = "SetWindowsHookExW")] static extern IntPtr SetWindowsHookEx(int id, HookProc f, IntPtr mod, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int c, IntPtr w, IntPtr l);
    [DllImport("user32.dll", EntryPoint = "GetMessageW")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
    [DllImport("user32.dll", EntryPoint = "PeekMessageW")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint r);
    [DllImport("user32.dll", EntryPoint = "PostThreadMessageW")] static extern bool PostThreadMessage(uint t, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetModuleHandleW")] static extern IntPtr GetModuleHandle(string n);
    [StructLayout(LayoutKind.Sequential)] struct PROPKEY { public Guid id; public uint pid; }
    [StructLayout(LayoutKind.Sequential)] struct PROPVAR { public ushort vt, r1, r2, r3; public IntPtr p, p2; }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore { [PreserveSig] int GetCount(out uint n); [PreserveSig] int GetAt(uint i, out PROPKEY k); [PreserveSig] int GetValue(ref PROPKEY k, out PROPVAR v); }
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, out IPropertyStore s);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVAR v);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr p, ref uint n, StringBuilder s);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetWindowTextW")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("user32.dll", EntryPoint = "PostMessageW")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] struct CURSOR { public int size, flags; public IntPtr h; public POINT p; }
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSOR c);
    [StructLayout(LayoutKind.Sequential)] struct THROTTLE { public uint v, control, state; }
    [StructLayout(LayoutKind.Sequential)] struct POWER { public byte ac, flag, percent, saver; public int left, full; }
    delegate void RecordProc(IntPtr r);
    [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr p, int c, ref THROTTLE t, int n);
    [DllImport("kernel32.dll")] static extern bool SetPriorityClass(IntPtr p, uint c);
    [DllImport("kernel32.dll")] static extern uint GetPriorityClass(IntPtr p);
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out POWER s);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
    [DllImport("powrprof.dll")] static extern uint PowerGetActiveScheme(IntPtr r, out IntPtr g);
    [DllImport("powrprof.dll")] static extern uint PowerSetActiveScheme(IntPtr r, ref Guid g);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "StartTraceW")] static extern int StartTrace(out long h, string n, IntPtr p);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "ControlTraceW")] static extern int ControlTrace(long h, string n, IntPtr p, uint c);
    [DllImport("advapi32.dll")] static extern int EnableTraceEx2(long h, ref Guid g, uint code, byte level, ulong any, ulong all, uint wait, IntPtr p);
    [DllImport("advapi32.dll", EntryPoint = "OpenTraceW", SetLastError = true)] static extern long OpenTrace(IntPtr log);
    [DllImport("advapi32.dll")] static extern int ProcessTrace(long[] h, uint n, IntPtr a, IntPtr b);
    [DllImport("advapi32.dll")] static extern int CloseTrace(long h);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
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

# Panodaki resmi dosyaya yaz. Alinti araci pano verisini gec hazirlayabilir, o yuzden birkac kez dene.
function Save-Shot([string]$path) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $why = 'panoda resim yok'
    for ($n = 0; $n -lt 12; $n++) {
        try {
            $img = [System.Windows.Forms.Clipboard]::GetImage()
            if ($null -ne $img) { try { $img.Save($path, [System.Drawing.Imaging.ImageFormat]::Png) } finally { $img.Dispose() }; return 'ok' }
            $d = [System.Windows.Forms.Clipboard]::GetDataObject()
            if ($null -ne $d -and $d.GetDataPresent('PNG')) { $s = $d.GetData('PNG'); if ($s -is [IO.Stream] -and $s.Length -gt 60) { $f = [IO.File]::Create($path); try { $s.Position = 0; $s.CopyTo($f) } finally { $f.Close() }; return 'ok png' } }
        } catch { $why = "$_" }
        Start-Sleep -Milliseconds 120
    }
    $why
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

# --- Windows bildirimleri: yalnizca WhatsApp ve Discord. Mesaj metni gunluge yazilmaz. ---
$listener = $null; $notifOn = $false; $notifAsk = $null; $notifState = ''; $seen = $null; $logos = @{}; $calls = @{}; $notifErr = ''
function Set-NotifState($s) { if ($script:notifState -ne $s) { $script:notifState = $s; Send 'notif-state' $s; Send 'log' ("bildirim izni: " + $s) } }
function Start-Notifs {
    try {
        [void][Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications.Management, ContentType = WindowsRuntime]
        [void][Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus, Windows.UI.Notifications.Management, ContentType = WindowsRuntime]
        [void][Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
        [void][Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType = WindowsRuntime]
        $script:listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
        $script:seen = $null
        if ("$($listener.GetAccessStatus())" -eq 'Allowed') { Set-NotifState 'ok'; return }
        # Izin penceresi acilir; cevabi beklerken donguyu durdurma
        $script:notifAsk = $asTask.MakeGenericMethod([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus]).Invoke($null, @($listener.RequestAccessAsync()))
    } catch { Set-NotifState 'error'; Send 'log' ("bildirim acilamadi: " + $_) }
}
function Get-AppKind($n, $texts) {
    $id = ''; $name = ''
    try { $id = "$($n.AppInfo.AppUserModelId)" } catch { }
    try { $name = "$($n.AppInfo.DisplayInfo.DisplayName)" } catch { }
    $all = "$id $name"
    if ($all -match 'whatsapp') { return 'whatsapp' }
    if ($all -match 'discord') { return 'discord' }
    foreach ($t in $texts) { if ($t -match '^(web\.)?whatsapp\.com$') { return 'whatsapp' }; if ($t -match '^(ptb\.|canary\.)?discord\.com$') { return 'discord' } }
    $null
}
function Get-Logo($n, $kind) {
    if ($logos.ContainsKey($kind)) { return $logos[$kind] }
    $img = $null
    try {
        [void][Windows.Foundation.Size, Windows.Foundation, ContentType = WindowsRuntime]
        $ref = $n.AppInfo.DisplayInfo.GetLogo((New-Object Windows.Foundation.Size(96, 96)))
        $img = Get-Cover @{ Thumbnail = $ref }
    } catch { }
    $logos[$kind] = $img
    $img
}
# Ekrandaki bildirimin tuslari: dogru bildirim oldugundan emin olmak icin arayanin adi da aranir
function Find-ToastButton([string]$title, [string]$act) {
    if (-not $script:uia) { Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $script:uia = $true }
    $A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]
    $cls = New-Object System.Windows.Automation.PropertyCondition($A::ClassNameProperty, 'Windows.UI.Core.CoreWindow')
    $btn = New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
    $want = if ($act -eq 'accept') { '^(kabul|yan.tla|cevapla|accept|answer|join|kat.l)' } else { '^(reddet|decline|reject|yoksay|ignore|kapat$)' }
    foreach ($w in $A::RootElement.FindAll($T::Children, $cls)) {
        $named = $false
        foreach ($e in $w.FindAll($T::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) { if ("$($e.Current.Name)".Contains($title)) { $named = $true; break } }
        if (-not $named) { continue }
        foreach ($b in $w.FindAll($T::Descendants, $btn)) { if ("$($b.Current.Name)" -match $want -and "$($b.Current.AutomationId)" -ne 'DismissButton') { return $b } }
    }
    $null
}
$listType = [Type]::GetType('System.Collections.Generic.IReadOnlyList`1')
# Sohbette gecen 'ariyor' sozu arama sanilmasin diye satirin tamami uymali
$callLine = '^((gelen )?(sesli |g.r.nt.l. )?arama|(seni |sizi )?ar.yor|incoming( voice| video)? call|(is )?calling( you)?)[ .!\u2026]*$'
$callTitle = '(ar.yor|is calling( you)?)[ .!\u2026]*$'
function Update-Notifs {
    if ($null -ne $notifAsk) {
        if (-not $notifAsk.IsCompleted) { return }
        $r = "$($notifAsk.Result)"; $script:notifAsk = $null
        Set-NotifState $(if ($r -eq 'Allowed') { 'ok' } else { 'denied' })
    }
    if ("$($listener.GetAccessStatus())" -ne 'Allowed') { Set-NotifState 'denied'; return }
    Set-NotifState 'ok'
    $list = Await ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) ($listType.MakeGenericType([Windows.UI.Notifications.UserNotification]))
    $now = @{}; $first = $null -eq $seen
    foreach ($n in $list) {
        $id = "$($n.Id)"; $now[$id] = $true
        if ($first -or $seen.ContainsKey($id)) { continue }
        $texts = @()
        try { $b = $n.Notification.Visual.GetBinding('ToastGeneric'); if ($b) { $texts = @($b.GetTextElements() | ForEach-Object { "$($_.Text)" } | Where-Object { $_ }) } } catch { }
        $kind = Get-AppKind $n $texts
        if (-not $kind) { continue }
        $texts = @($texts | Where-Object { $_ -notmatch '^((web|ptb|canary)\.)?(whatsapp|discord)\.com$' })
        $title = if ($texts.Count) { $texts[0] } else { '' }
        $body = if ($texts.Count -gt 1) { ($texts[1..($texts.Count - 1)] -join "`n") } else { '' }
        if ($body.Length -gt 400) { $body = $body.Substring(0, 400) }
        $call = ($title -match $callTitle) -or @($body -split "`n" | Where-Object { $_ -match $callLine }).Count -gt 0
        Send 'notif' @{ id = $id; app = $kind; title = $title; body = $body; call = [bool]$call; logo = (Get-Logo $n $kind) }
        if ($call) { $calls[$id] = @{ title = $title; tries = 0; found = $false } }
    }
    $script:seen = $now
    foreach ($id in @($calls.Keys)) {
        if (-not $now.ContainsKey($id)) { $calls.Remove($id); Send 'notif-gone' $id; continue }
        $c = $calls[$id]
        if (-not $c.found -and $c.tries -lt 6 -and $c.title) {
            $c.tries++
            $yes = $null -ne (Find-ToastButton $c.title 'accept'); $no = $null -ne (Find-ToastButton $c.title 'decline')
            if ($yes -or $no) { $c.found = $true; Send 'notif-call' @{ id = $id; accept = $yes; decline = $no } }
            elseif ($c.tries -eq 6) { Send 'log' ("arama tuslari bulunamadi") }
        }
    }
}

[DPNative]::Out = $out
$notes = 0; $lastNote = ''; $gameMode = $false; $game = $null; $gameGone = 0; $powerWas = ''; $nextCalm = 0; $panel = $false
function End-Game {
    if ($null -eq $script:game) { return }
    $script:game = $null; [DPNative]::WatchKey($false); [DPNative]::Fps($false) | Out-Null; [DPNative]::PingLoop($false); [DPNative]::Calm($false, '') | Out-Null
    if ($script:powerWas) { [DPNative]::PowerBack($script:powerWas); $script:powerWas = ''; Send 'power' '' }
    Send 'game' $null
}
$shellUi = $false; $dock = $false; $barHidden = $false; $nextDock = 0; $lastDock = $null; $dockErr = ''
$iconsShown = $true; $lastFg = ''; $nextNotif = 0; $nextFg = 0; $nextBin = 0; $lastBin = -2; $dragSeen = 0; $dragOn = $false; $nextVol = 0; $lastVol = ''; $mixer = $false; $nextMix = 0; $audioError = ''; $holding = $false
$inv = [Globalization.CultureInfo]::InvariantCulture
$clock = [Diagnostics.Stopwatch]::StartNew(); $nextMedia = 0; $nextDesk = 0
$read = $in.ReadLineAsync()
try {
    while ($true) {
        # Bosken seyrek, tam ekran oyunda cok seyrek; yalnizca bir sey suruklenirken sik bak
        $pause = if ($holding) { 30 } elseif ($lastFg -eq 'full') { 1000 } elseif ([DPNative]::Buttons()) { 80 } else { 250 }
        if ($read.Wait($pause)) {
            $line = $read.Result
            if ($null -eq $line) { break }
            $read = $in.ReadLineAsync()
            $a = $line.Split("`t")
            try {
                switch ($a[0]) {
                    'icon' {
                        $png = $null
                        try { $png = [DPNative]::Icon($a[2], 256) } catch { Send 'log' ("simge: " + $a[2] + " " + $_) }
                        Send 'icon' $png $a[1]
                    }
                    'bin' { $nextBin = 0 }
                    'notif' { $notifOn = $a[1] -eq '1'; if ($notifOn) { Start-Notifs; $nextNotif = 0 } else { $listener = $null; $notifAsk = $null; $notifState = ''; $calls.Clear() } }
                    'ntfremove' { if ($listener) { $listener.RemoveNotification([uint32]$a[1]) } }
                    'ntfcall' {
                        $ok = $false
                        if ($calls.ContainsKey($a[1])) {
                            $b = Find-ToastButton $calls[$a[1]].title $a[2]
                            if ($b) { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); $ok = $true }
                        }
                        Send 'notif-did' @{ id = $a[1]; ok = $ok }
                    }
                    'gamemode' { $gameMode = $a[1] -eq '1'; if (-not $gameMode) { End-Game } }
                    'powerback' { [DPNative]::PowerBack($a[1]) }
                    'panel' {
                        $panel = $a[1] -eq '1'; [DPNative]::PingLoop($panel); $nextMedia = 0
                        if ($panel -and $a[2] -eq '1') { $r = [DPNative]::Fps($true); Send 'fps-state' $r; if ($r -ne 0) { Send 'log' ("fps: " + $r) } } else { [DPNative]::Fps($false) | Out-Null }
                    }
                    'fpsgrant' {
                        # Tek seferlik: bu kullaniciyi Windows'un Performance Log Users grubuna ekler. Windows yonetici onayi sorar.
                        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
                        $cmd = "Add-LocalGroupMember -SID 'S-1-5-32-559' -Member '$me' -ErrorAction Stop"
                        $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("try { $cmd } catch { if (`$_.FullyQualifiedErrorId -notmatch 'MemberExists') { exit 1 } }"))
                        $ok = $false
                        try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -PassThru -Wait -ArgumentList '-NoProfile', '-EncodedCommand', $enc; $ok = $p.ExitCode -eq 0 } catch { }
                        Send 'fps-grant' $ok
                    }
                    'dock' { $dock = $a[1] -eq '1'; $lastDock = $null; $nextDock = 0 }
                    'behind' { $c = [Globalization.CultureInfo]::InvariantCulture; [DPNative]::Behind([int]$a[1], [double]::Parse($a[2], $c), [double]::Parse($a[3], $c), [double]::Parse($a[4], $c), [double]::Parse($a[5], $c)) }
                    'winkey' { [DPNative]::WinKey($a[1] -eq '1', $OwnerPid) }
                    'hot' { [DPNative]::Hot($a[1]) }
                    'presses' { [DPNative]::WatchPress($a[1] -eq '1') }
                    'lock' { [DPNative]::Lock() }
                    'sleep' { [DPNative]::Sleep() }
                    'taskbar' { $barHidden = $a[1] -eq '0'; [DPNative]::Taskbar(-not $barHidden) }
                    'wfocus' { [DPNative]::Focus([long]$a[1]); $nextDock = 0 }
                    'wmin' { [DPNative]::Minimize([long]$a[1]); $nextDock = 0 }
                    'wclose' { [DPNative]::Close([long]$a[1]); $nextDock = $clock.ElapsedMilliseconds + 250 }
                    'mixer' { $mixer = $a[1] -eq '1'; $nextMix = 0 }
                    'setvol' { [DPNative]::SetVolume($a[1], [double]::Parse($a[2], $inv), [int]$a[3]); $nextVol = $clock.ElapsedMilliseconds + 400; $nextMix = $clock.ElapsedMilliseconds + 700 }
                    'shellop' { [DPNative]::ShellOp($a[1], $a[2], $a[3]) }
                    'runas' { [DPNative]::RunAs($a[1]) }
                    'props' { [DPNative]::Properties($a[1]) }
                    'setclip' {
                        $files = New-Object System.Collections.Specialized.StringCollection
                        [void]$files.Add($a[1])
                        [System.Windows.Clipboard]::SetFileDropList($files)
                    }
                    'saveshot' { $r = Save-Shot $a[1]; if ($r -notlike 'ok*') { Send 'log' ('ekran goruntusu: ' + $r) }; Send 'shotsaved' ($r -like 'ok*') }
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
        if ($gameMode) {
            if ($null -eq $game) {
                if ($lastFg -eq 'full') {
                    $g = [DPNative]::GameExe()
                    if ($g) {
                        $game = $g; $gameGone = 0; $nextCalm = $now + 30000; $n = 0
                        try { $powerWas = [DPNative]::PowerHigh(); if ($powerWas) { Send 'power' $powerWas }; $n = [DPNative]::Calm($true, $game) } catch { Send 'log' ("oyun modu: " + $_) }
                        [DPNative]::WatchKey($true); Send 'game' @{ calmed = $n; power = [bool]$powerWas }; Send 'log' ("oyun modu: " + $game + ", sakinlesen " + $n + ", guc " + [bool]$powerWas)
                    }
                }
            } elseif ($lastFg -eq 'full') {
                $gameGone = 0
                if ($now -ge $nextCalm) { $nextCalm = $now + 30000; try { [DPNative]::Calm($true, $game) | Out-Null } catch { } }
            } elseif ($gameGone -eq 0) { $gameGone = $now } elseif ($now - $gameGone -gt 20000) { End-Game }  # kisa alt-tab modu bozmaz
        }
        if ($dock -and $lastFg -ne 'full' -and $now -ge $nextDock) {
            $nextDock = $now + 700
            try {
                $w = [DPNative]::Windows($OwnerPid); $k = ($w | ForEach-Object { $_ -join '|' }) -join "`n"
                if ($k -ne $lastDock) {
                    $lastDock = $k
                    Send 'windows' @(foreach ($s in $w) { @{ h = $s[0]; title = $s[1]; path = $s[2]; app = $s[3]; name = $s[4]; active = ($s[5] -eq '1'); min = ($s[6] -eq '1') } })
                }
            } catch { if ("$_" -ne $dockErr) { $dockErr = "$_"; Send 'log' ("dock: " + $_) } }
            if ($barHidden) { [DPNative]::Taskbar($false) }
        }
        if ($notifOn -and $listener -and $null -eq $game -and $now -ge $nextNotif) {
            $nextNotif = $now + $(if ($lastFg -eq 'full') { 3000 } elseif ($notifState -eq 'denied') { 5000 } else { 900 })
            try { Update-Notifs } catch { if ("$($_.Exception.GetType().Name)" -ne $notifErr) { $notifErr = "$($_.Exception.GetType().Name)"; Set-NotifState 'error'; Send 'log' ("bildirim: " + $_) } }
        }
        if ([DPNative]::NewShot($OwnerPid)) { Send 'shot' $true }
        $d = [DPNative]::ShotNote(); if ($d) { Send 'log' $d }
        if ($now -ge $nextVol) {
            $nextVol = $now + $(if ($mixer) { 450 } elseif ($lastFg -eq 'full') { 5000 } else { 1200 })
            try {
                $v = [DPNative]::Master(); $k = "$($v[0])|$($v[1])"
                if ($k -ne $lastVol) { $lastVol = $k; Send 'volume' @{ level = $v[0]; muted = ($v[1] -eq 1) } }
            } catch { if ("$_" -ne $audioError) { $audioError = "$_"; Send 'log' ("ses: " + $_); Send 'volume' $null } }
        }
        if ($mixer -and $now -ge $nextMix) {
            $nextMix = $now + 800
            try {
                $list = @(foreach ($s in [DPNative]::Mixer()) { @{ id = $s[0]; name = $s[1]; level = [double]::Parse($s[2], $inv); muted = ($s[3] -eq '1'); active = ($s[4] -eq '1') } })
                Send 'mixer' $list
            } catch { if ("$_" -ne $audioError) { $audioError = "$_"; Send 'log' ("karistirici: " + $_) } }
        }
        if ([DPNative]::FileDrag()) { $dragSeen++ } else { $dragSeen = 0 }
        if ([DPNative]::Held() -ne $holding) { $holding = -not $holding; [DPNative]::Hook($holding, $OwnerPid); Send 'holding' $holding }
        if ($holding) { for ($c = [DPNative]::Clicks(); $c -gt 0; $c--) { Send 'rclick' $true } }
        if (($dragSeen -ge 2) -ne $dragOn) { $dragOn = -not $dragOn; Send 'drag' $dragOn }
        if ($now -ge $nextFg) {
            $nextFg = $now + 240
            $fg = [DPNative]::Foreground($OwnerPid)
            $d = [DPNative]::Note(); if ($d -and $notes -lt 60 -and $d -ne $lastNote) { $notes++; $lastNote = $d; Send 'log' ('pencere: ' + $d + ' durum=' + $fg) }
            if ([DPNative]::ShellUi() -ne $shellUi) { $shellUi = -not $shellUi; Send 'shellui' $shellUi }
            if ($fg -and $fg -ne $lastFg) { $lastFg = $fg; Send 'fg' $fg }
        }
        if ($now -ge $nextBin) {
            $nextBin = $now + $(if ($lastFg -eq 'full') { 60000 } else { 8000 })
            $n = [DPNative]::BinCount()
            if ($n -ne $lastBin) { $lastBin = $n; Send 'bin' $n }
        }
        if ($now -ge $nextMedia) {
            $nextMedia = $now + $(if ($lastFg -eq 'full' -and -not $panel) { 4000 } elseif ($hadMedia) { 950 } else { 2000 })
            try { Update-Media } catch { if ("$_" -ne $lastError) { $lastError = "$_"; Send 'log' ("medya: " + $_) } }
        }
        if ($now -ge $nextDesk) { $nextDesk = $now + 3000; if (-not $iconsShown) { [DPNative]::DesktopIcons($false) } }
    }
} finally { try { End-Game } catch { }; [DPNative]::DesktopIcons($true); if ($barHidden) { [DPNative]::Taskbar($true) } }
