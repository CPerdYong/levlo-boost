// 在哪个屏幕玩：接了多个屏幕时，每个游戏可以记住要开在哪个屏幕
//  - Unity 游戏（原神、星铁、绝区零、崩坏3…），由 Levlo 启动时加上 Unity 自己的 -monitor N
//  - 所有游戏：窗口出现后，如果不在选的屏幕上，就把窗口移过去（独占全屏的游戏可能移不动，最多试几次就停）
import { screen } from 'electron'
import { ps, psValue } from './sys.js'

/** 现在接着的屏幕，顺序和 Windows 一样；w / h 是实际像素 */
export function listDisplays() {
  try {
    const all = screen.getAllDisplays() || []
    const primaryId = screen.getPrimaryDisplay()?.id
    return all.map((d, index) => {
      const sf = Number(d.scaleFactor) || 1
      return {
        index,
        primary: primaryId != null && d.id === primaryId,
        internal: !!d.internal,
        label: String(d.label || ''),
        w: Math.round((d.size?.width || d.bounds?.width || 0) * sf),
        h: Math.round((d.size?.height || d.bounds?.height || 0) * sf),
        hz: Math.round(Number(d.displayFrequency) || 0)
      }
    })
  } catch {
    return []
  }
}

/** 界面传来的选择 → 要保存的内容；不像样的 → null（= 主屏幕，也就是不指定） */
export function cleanScreen(v) {
  if (!v || typeof v !== 'object') return null
  const int = (x) => Math.max(0, Math.min(100000, Math.round(Number(x) || 0)))
  const s = { index: int(v.index), primary: !!v.primary, w: int(v.w), h: int(v.h), label: String(v.label || '').slice(0, 64) }
  return s.w && s.h ? s : null
}

/**
 * 选的屏幕现在是哪一个：同样大小 + 同样是不是主屏幕 → 同名 → 同一个位置且同样大小；都不对 = 没接着（null）
 */
export function findDisplay(choice, displays = listDisplays()) {
  if (!choice) return null
  const same = displays.filter((d) => d.w === choice.w && d.h === choice.h && d.primary === choice.primary)
  if (same.length === 1) return same[0]
  const named = same.find((d) => choice.label && d.label === choice.label)
  if (named) return named
  const at = displays[choice.index]
  if (at && at.w === choice.w && at.h === choice.h) return at
  return same[0] || null
}

/** Unity 的 -monitor 编号：主屏幕是 1，其他屏幕按 Windows 的顺序往后排；选的是主屏幕 → 不用加 */
export function unityMonitor(target, displays) {
  if (!target || target.primary) return null
  const order = [...displays.filter((d) => d.primary), ...displays.filter((d) => !d.primary)]
  const n = order.findIndex((d) => d.index === target.index) + 1
  return n > 1 ? n : null
}

// 把游戏窗口移到选的屏幕。全部在 C# 里做，PowerShell 只负责找到目标屏幕的位置。
// 有标题栏的窗口：放在目标屏幕正中；没有标题栏的（无边框全屏）：铺满目标屏幕。
// 一直看 90 秒（有的游戏先开个小窗口，过一会儿才开主窗口），最多移 3 次：移不动就是独占全屏，不再折腾。
const WIN_CS =
  'using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Threading; ' +
  'public static class LevloWin { ' +
  '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); ' +
  '[DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int c, uint f); ' +
  '[DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r); ' +
  '[DllImport("user32.dll")] static extern bool IsIconic(IntPtr h); ' +
  '[DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i); ' +
  'struct R { public int L; public int T; public int Rt; public int B; } ' +
  'static IntPtr Find(string[] names) { foreach (string n in names) { foreach (Process p in Process.GetProcessesByName(n)) { ' +
  'try { IntPtr h = p.MainWindowHandle; if (h != IntPtr.Zero) return h; } catch {} } } return IntPtr.Zero; } ' +
  'public static string Place(string[] names, int bx, int by, int bw, int bh, int wx, int wy, int ww, int wh, int seconds) { ' +
  'DateTime end = DateTime.Now.AddSeconds(seconds); int moves = 0; bool seen = false; ' +
  'while (DateTime.Now < end) { IntPtr h = Find(names); ' +
  'if (h != IntPtr.Zero && !IsIconic(h)) { seen = true; R r; GetWindowRect(h, out r); ' +
  'int w = r.Rt - r.L; int hh = r.B - r.T; int cx = r.L + w / 2; int cy = r.T + hh / 2; ' +
  'bool inside = cx >= bx && cx < bx + bw && cy >= by && cy < by + bh; ' +
  'if (!inside) { if (moves >= 3) return "refused"; ' +
  'bool framed = (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000; ' +
  'if (framed) SetWindowPos(h, IntPtr.Zero, wx + Math.Max(0, (ww - w) / 2), wy + Math.Max(0, (wh - hh) / 2), 0, 0, 0x0015); ' +
  'else SetWindowPos(h, IntPtr.Zero, bx, by, bw, bh, 0x0014); moves++; } } ' +
  'Thread.Sleep(1500); } ' +
  'if (!seen) return "nowindow"; return moves > 0 ? "moved" : "already"; } ' +
  '}'

/**
 * 在后台把游戏窗口放到选的屏幕上（names = 游戏的进程名，不带 .exe）。
 * 返回 moved / already / refused / nowindow / noscreen
 */
export async function placeWindow(names, target, seconds = 90) {
  if (!target || !names?.length) return 'noscreen'
  const r = await ps(
    `Add-Type -TypeDefinition '${WIN_CS}';
     [LevloWin]::SetProcessDPIAware() | Out-Null;
     Add-Type -AssemblyName System.Windows.Forms;
     $t=${psValue({ index: target.index, primary: !!target.primary, w: target.w, h: target.h })};
     $n=[string[]]${psValue(names)};
     $all=@([System.Windows.Forms.Screen]::AllScreens);
     $c=@($all | Where-Object { $_.Bounds.Width -eq $t.w -and $_.Bounds.Height -eq $t.h -and $_.Primary -eq $t.primary });
     $s=$null; if ($c.Count -ge 1) { $s=$c[0] } elseif ($t.index -lt $all.Count) { $s=$all[$t.index] };
     if ($s -eq $null) { Write-Output 'noscreen' } else {
       $b=$s.Bounds; $w=$s.WorkingArea;
       Write-Output ([LevloWin]::Place($n, $b.X, $b.Y, $b.Width, $b.Height, $w.X, $w.Y, $w.Width, $w.Height, ${Math.round(seconds)})) }`,
    (seconds + 30) * 1000
  )
  return r.stdout.trim() || 'nowindow'
}
