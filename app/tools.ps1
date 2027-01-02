param([int]$OwnerPid = 0)
# Dynamic Piece araclari: uygulama listesi, dosya dizininde arama, ag / bluetooth / ekran parlakligi / ses cikisi.
# Yalnizca gerektiginde baslatilir, bir sure kullanilmayinca ve oyunda kapatilir.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8); $out.AutoFlush = $true
$in = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
function Send($type, $data, $id) { $o = @{ type = $type; data = $data }; if ($null -ne $id) { $o.id = $id }; $out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 5)) }
$logged = @{}
function Fail($what, $e) { $k = "$what $($e.Exception.GetType().Name)"; if (-not $logged[$k]) { $logged[$k] = 1; Send 'log' ("$what" + ': ' + $e) } }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait(4000)) { throw 'zaman asimi' }; $t.Result }

# --- Uygulamalar ---
function Get-Menu([string]$dir, [string]$folder, [int]$deep) {
    $ns = $sh.Namespace($dir); if ($null -eq $ns) { return }
    foreach ($i in $ns.Items()) {
        if ($i.IsFolder -and [IO.Directory]::Exists($i.Path)) { if ($deep -lt 3) { Get-Menu $i.Path $(if ($folder) { $folder } else { $i.Name }) ($deep + 1) } }
        elseif ($i.Path -match '\.(lnk|url|appref-ms)$') { @{ n = "$($i.Name)"; p = "$($i.Path)"; f = $folder } }
    }
}
function Get-Profile {
    $u = [Security.Principal.WindowsIdentity]::GetCurrent(); $sid = $u.User.Value; $name = ''; $img = $null
    try { $k = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\LogonUI'; if ($k.LastLoggedOnUserSID -eq $sid) { $name = "$($k.LastLoggedOnDisplayName)" } } catch { }
    if (-not $name) { $name = $env:USERNAME }
    $files = @()
    try { $k = Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AccountPicture\Users\$sid"; $files += $k.Image192, $k.Image240, $k.Image96 } catch { }
    $files += "$env:ProgramData\Microsoft\User Account Pictures\user-192.png"
    foreach ($f in $files) { if ($f -and [IO.File]::Exists($f) -and (New-Object IO.FileInfo $f).Length -lt 3MB) { $img = [Convert]::ToBase64String([IO.File]::ReadAllBytes($f)); break } }
    @{ name = $name; img = $img }
}
function Get-Apps {
    $script:sh = New-Object -ComObject Shell.Application
    $apps = @(foreach ($i in $sh.Namespace('shell:AppsFolder').Items()) { @{ n = "$($i.Name)"; id = "$($i.Path)" } })
    $menu = @(foreach ($d in [Environment]::GetFolderPath('CommonPrograms'), [Environment]::GetFolderPath('Programs')) { try { Get-Menu $d '' 0 } catch { Fail 'menu' $_ } })
    $drives = @([IO.DriveInfo]::GetDrives() | Where-Object { ($_.DriveType -eq 'Fixed' -or $_.DriveType -eq 'Removable') -and $_.IsReady } | ForEach-Object { $_.Name })
    $prof = $null; try { $prof = Get-Profile } catch { Fail 'profil' $_ }
    Send 'apps' @{ apps = $apps; menu = $menu; drives = $drives; profile = $prof }
}

# --- Windows'un dosya dizini ---
$db = $null
function Query([string]$sql) {
    if ($null -eq $script:db) { Add-Type -AssemblyName System.Data; $script:db = New-Object System.Data.OleDb.OleDbConnection "Provider=Search.CollatorDSO;Extended Properties='Application=Windows';"; $script:db.Open() }
    $c = $script:db.CreateCommand(); $c.CommandText = $sql; $c.CommandTimeout = 6; $r = $c.ExecuteReader()
    try { while ($r.Read()) { "$($r.GetValue(0))" } } finally { $r.Close() }
}
function Find($id, [string]$q) {
    $w = @($q -replace '["''*%\[\]\(\)]', ' ' -split '\s+' | Where-Object { $_ }); if ($w.Count -eq 0) { Send 'found' @{ names = @(); text = @() } $id; return }
    $t = ($w | ForEach-Object { '"' + $_ + '*"' }) -join ' AND '
    $names = @(); $text = @()
    try { $names = @(Query "SELECT TOP 80 System.ItemPathDisplay FROM SystemIndex WHERE SCOPE='file:' AND CONTAINS(System.FileName, '$t') ORDER BY System.DateModified DESC") } catch { $script:db = $null; Fail 'dizin' $_ }
    Send 'found' @{ names = $names; text = @(); more = $true } $id
    if ($q.Trim().Length -ge 3 -and $null -ne $script:db) { try { $text = @(Query "SELECT TOP 20 System.ItemPathDisplay FROM SystemIndex WHERE SCOPE='file:' AND CONTAINS(System.Search.Contents, '$t') ORDER BY System.Search.Rank DESC") } catch { $script:db = $null; Fail 'icerik' $_ } }
    Send 'found' @{ names = @(); text = $text; more = $false } $id
}

# --- Denetim paneli ---
$ready = $false; $radios = @(); $bright = $null
function Start-System {
    if ($ready) { return }; $script:ready = $true
    try {
        [void][Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]; [void][Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime]; [void][Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType = WindowsRuntime]
        [void](Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
        $script:radios = @(Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]))
    } catch { Fail 'radyo' $_ }
    try { [void][Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime] } catch { Fail 'ag' $_ }
    try {
        [void][Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]; [void][Windows.Devices.Enumeration.DeviceInformationCollection, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
        [void][Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]; [void][Windows.Devices.Bluetooth.BluetoothConnectionStatus, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
        [void][Windows.Media.Devices.MediaDevice, Windows.Media.Devices, ContentType = WindowsRuntime]; [void][Windows.Media.Devices.AudioDeviceRole, Windows.Media.Devices, ContentType = WindowsRuntime]
    } catch { Fail 'aygit' $_ }
}
function Get-Radio($kind) { $radios | Where-Object { "$($_.Kind)" -eq $kind } | Select-Object -First 1 }
function Get-Devices([string]$sel) { @(Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($sel)) ([Windows.Devices.Enumeration.DeviceInformationCollection])) }
function Get-Bright { try { $script:bright = [int](@((New-Object System.Management.ManagementObjectSearcher 'root\wmi', 'SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE').Get())[0].CurrentBrightness) } catch { $script:bright = -1 } }
function Send-System {
    Start-System
    $net = @{ on = $false; wifi = $false; name = ''; radio = $null }; $bt = $null; $outs = @()
    try { $p = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile(); if ($p) { $net.on = $true; $net.name = "$($p.ProfileName)"; $net.wifi = [bool]$p.IsWlanConnectionProfile; if ($net.wifi) { $net.bars = [int]$p.GetSignalBars() } } } catch { Fail 'ag' $_ }
    try { $r = Get-Radio 'WiFi'; if ($r) { $net.radio = "$($r.State)" -eq 'On' } } catch { }
    try {
        $r = Get-Radio 'Bluetooth'
        if ($r) { $bt = @{ on = "$($r.State)" -eq 'On'; devices = @() }; if ($bt.on) { $bt.devices = @(Get-Devices ([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromConnectionStatus([Windows.Devices.Bluetooth.BluetoothConnectionStatus]::Connected)) | ForEach-Object { "$($_.Name)" }) } }
    } catch { Fail 'bluetooth' $_ }
    try {
        $now = [Windows.Media.Devices.MediaDevice]::GetDefaultAudioRenderId([Windows.Media.Devices.AudioDeviceRole]::Default)
        $outs = @(Get-Devices ([Windows.Media.Devices.MediaDevice]::GetAudioRenderSelector()) | Where-Object { $_.IsEnabled } | ForEach-Object { @{ id = "$($_.Id)"; name = "$($_.Name)"; on = $_.Id -eq $now } })
    } catch { Fail 'cikislar' $_ }
    if ($null -eq $bright) { Get-Bright }
    $langs = 1; try { Add-Type -AssemblyName System.Windows.Forms; $langs = [System.Windows.Forms.InputLanguage]::InstalledInputLanguages.Count } catch { }
    Send 'system' @{ net = $net; bt = $bt; outs = $outs; bright = $bright; langs = $langs }
}
function Set-Output([string]$id) {
    if (-not ('DPAudio' -as [Type])) {
        Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class DPAudio
{
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class Client { }
    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig { void a(); void b(); void c(); void d(); void e(); void f(); void g(); void h(); void i(); void j(); [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role); }
    public static int Set(string id) { var p = (IPolicyConfig)new Client(); int r = 0; for (int k = 0; k < 3; k++) r |= p.SetDefaultEndpoint(id, k); return r; }
}
'@
    }
    if ($id -match '(\{0\.0\.0\.[0-9a-fA-F]+\}\.\{[0-9a-fA-F-]+\})') { $r = [DPAudio]::Set($Matches[1]); if ($r -ne 0) { Send 'log' "cikis: $r" } }
}

while ($true) {
    $line = $in.ReadLine(); if ($null -eq $line) { break }
    $a = $line.Split("`t")
    try {
        switch ($a[0]) {
            'apps' { Get-Apps }
            'find' { Find $a[1] $a[2] }
            'system' { Send-System }
            'radio' {
                Start-System; $r = Get-Radio $a[1]
                if ($r) { $s = [Windows.Devices.Radios.RadioState]$(if ($a[2] -eq '1') { 'On' } else { 'Off' }); $x = Await ($r.SetStateAsync($s)) ([Windows.Devices.Radios.RadioAccessStatus]); if ("$x" -ne 'Allowed') { Send 'log' "radyo izni: $x" } }
                Send-System
            }
            'bright' { $v = [Math]::Max(5, [Math]::Min(100, [int]$a[1])); foreach ($m in (New-Object System.Management.ManagementObjectSearcher 'root\wmi', 'SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE').Get()) { [void]$m.InvokeMethod('WmiSetBrightness', @([uint32]0, [byte]$v)) }; $bright = $v }
            'output' { Set-Output $a[1]; Start-Sleep -Milliseconds 250; Send-System }
        }
    } catch { Fail "komut $($a[0])" $_; if ($a[0] -eq 'find') { Send 'found' @{ names = @(); text = @(); more = $false } $a[1] } elseif ($a[0] -in 'system', 'radio', 'output') { Send 'system' $null } }
}
