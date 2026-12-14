# Постоянный помощник: нажатия клавиш и возврат фокуса. Команды приходят строками в stdin.
Add-Type -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
'@ -Name K -Namespace W
$saved = [IntPtr]::Zero
function Down($vk) { [W.K]::keybd_event($vk, 0, 0, [UIntPtr]::Zero) }
function Up($vk) { [W.K]::keybd_event($vk, 0, 2, [UIntPtr]::Zero) }
function Tap($vk) { Down $vk; Up $vk }
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $parts = $line.Trim() -split ':', 2
  switch ($parts[0]) {
    'remember'  { $fg = [W.K]::GetForegroundWindow(); if ($fg.ToInt64() -ne [int64]$parts[1]) { $saved = $fg } }
    'restore'   { if ($saved -ne [IntPtr]::Zero) { [void][W.K]::SetForegroundWindow($saved) } }
    'paste'     { Down 0x11; Tap 0x56; Up 0x11 }
    'playpause' { Tap 0xB3 }
    'next'      { Tap 0xB0 }
    'prev'      { Tap 0xB1 }
    'volup'     { Tap 0xAF }
    'voldown'   { Tap 0xAE }
    'mute'      { Tap 0xAD }
  }
}
