# Works one Windows file dialog of one app, for scripts/accept-native.js.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File native-dialog.ps1 -ProcessId 1234 `
#     -Title "Export patch to a new file" -Action save -Folder C:\scratch -OnPrompt yes
#
# -Action inspect reads the dialog and leaves it open, save puts a name in the file name box and
# presses Save, cancel presses Cancel. The name is -Path as given, or with -Folder the name the box
# already shows, in that folder: what a person does who picks another folder and keeps the name.
# -Typing picks one of two ways to put the name in the box. -OnPrompt says how to answer a prompt
# that Save brings up (yes, no, or none to leave it alone). It prints one line, "NATIVE-DIALOG " and a
# JSON object of what it saw and did, and exits 0 when it did what was asked. It cannot see which
# file the dialog then hands to the app; the caller has to check that.
#
# It only looks at windows that belong to -ProcessId or to a process that one started, and it talks
# to them with window messages. It never sends keystrokes or mouse moves to the desktop and never
# takes the focus, so it cannot land on another program's window.
# Keep this file ASCII and in Windows PowerShell 5.1 syntax, and the C# below in C# 5: a stock PC has
# no newer PowerShell or compiler.
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$Title,
  [ValidateSet('inspect', 'save', 'cancel')][string]$Action = 'inspect',
  [string]$Path = '',
  [string]$Folder = '',
  [ValidateSet('notify', 'keys')][string]$Typing = 'notify',
  [ValidateSet('none', 'yes', 'no')][string]$OnPrompt = 'none',
  [ValidateRange(1, 120)][int]$TimeoutSeconds = 30,
  [switch]$Dump
)
$ErrorActionPreference = 'Stop'

$source = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class LiminalNativeDialog
{
    private delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
    private delegate bool Condition();

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")]
    private static extern IntPtr SendRead(IntPtr hwnd, uint message, IntPtr wParam, StringBuilder lParam, uint flags, uint timeoutMs, out IntPtr result);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")]
    private static extern IntPtr SendWrite(IntPtr hwnd, uint message, IntPtr wParam, string lParam, uint flags, uint timeoutMs, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")]
    private static extern IntPtr Send(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeoutMs, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "PostMessageW")]
    private static extern bool Post(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

    private const uint WM_SETTEXT = 0x000C, WM_GETTEXT = 0x000D, WM_GETTEXTLENGTH = 0x000E, WM_CLOSE = 0x0010;
    private const uint WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_CHAR = 0x0102, WM_COMMAND = 0x0111, BM_CLICK = 0x00F5, TDM_CLICK_BUTTON = 0x0466;
    private const uint EM_SETSEL = 0x00B1, EM_SETMODIFY = 0x00B9;
    private const uint SMTO_ABORTIFHUNG = 0x0002, GW_OWNER = 4, GA_PARENT = 1;
    // Control ids: the file name box of the Windows file dialog and its address bar, then the usual dialog buttons.
    private const int FILE_NAME_BOX = 1001, ADDRESS_BAR = 1001, IDOK = 1, IDCANCEL = 2, IDYES = 6, IDNO = 7;
    // What an edit box tells the list it sits in, and what that list tells the dialog, when a person types.
    private const int EN_CHANGE = 0x0300, EN_UPDATE = 0x0400, CBN_EDITCHANGE = 5, CBN_EDITUPDATE = 6;

    public static bool Ok;
    private static List<uint> family;
    private static List<string> fields;
    private static IntPtr dialog;
    private static bool described;

    // JSON by hand, ASCII only, so the console's code page cannot change what the caller reads.
    private static string Quote(string text)
    {
        if (text == null) return "null";
        StringBuilder quoted = new StringBuilder("\"");
        foreach (char c in text)
        {
            if (c == '"' || c == '\\') quoted.Append('\\').Append(c);
            else if (c >= ' ' && c <= '~') quoted.Append(c);
            else quoted.Append("\\u").Append(((int)c).ToString("x4"));
        }
        return quoted.Append('"').ToString();
    }
    private static string Flag(bool value) { return value ? "true" : "false"; }
    private static string Listed(List<string> items)
    {
        List<string> quoted = new List<string>();
        foreach (string item in items) quoted.Add(Quote(item));
        return "[" + String.Join(",", quoted.ToArray()) + "]";
    }
    private static void Put(string key, string json) { fields.Add(Quote(key) + ":" + json); }

    private static string ClassOf(IntPtr hwnd)
    {
        StringBuilder name = new StringBuilder(260);
        GetClassNameW(hwnd, name, 256);
        return name.ToString();
    }
    private static uint ProcessOf(IntPtr hwnd)
    {
        uint id;
        GetWindowThreadProcessId(hwnd, out id);
        return id;
    }
    // WM_GETTEXT, not GetWindowText: only the message reads a control that lives in another process.
    private static string TextOf(IntPtr hwnd)
    {
        IntPtr length, copied;
        if (Send(hwnd, WM_GETTEXTLENGTH, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 2000, out length) == IntPtr.Zero) return null;
        int count = (int)Math.Min(length.ToInt64(), 4000);
        if (count <= 0) return "";
        StringBuilder text = new StringBuilder(count + 2);
        if (SendRead(hwnd, WM_GETTEXT, new IntPtr(count + 1), text, SMTO_ABORTIFHUNG, 2000, out copied) == IntPtr.Zero) return null;
        return text.ToString();
    }
    private static bool Gone(IntPtr hwnd) { return !IsWindow(hwnd) || !IsWindowVisible(hwnd); }
    // True when the owners above hwnd lead to owner. A prompt that a dialog raises is owned by that dialog.
    private static bool OwnedBy(IntPtr hwnd, IntPtr owner)
    {
        for (int step = 0; step < 8 && hwnd != IntPtr.Zero; step++)
        {
            hwnd = GetWindow(hwnd, GW_OWNER);
            if (hwnd == owner) return true;
        }
        return false;
    }
    private static bool WaitFor(Condition met, int milliseconds)
    {
        DateTime end = DateTime.UtcNow.AddMilliseconds(milliseconds);
        while (true)
        {
            if (met()) return true;
            if (DateTime.UtcNow >= end) return false;
            Thread.Sleep(100);
        }
    }

    // Top-level windows of the app's own processes, and nobody else's.
    private static List<IntPtr> TopLevel()
    {
        List<IntPtr> found = new List<IntPtr>();
        EnumProc each = delegate(IntPtr hwnd, IntPtr unused) { if (family.Contains(ProcessOf(hwnd))) found.Add(hwnd); return true; };
        EnumWindows(each, IntPtr.Zero);
        GC.KeepAlive(each);
        return found;
    }
    private static List<IntPtr> Inside(IntPtr parent)
    {
        List<IntPtr> found = new List<IntPtr>();
        EnumProc each = delegate(IntPtr hwnd, IntPtr unused) { found.Add(hwnd); return true; };
        EnumChildWindows(parent, each, IntPtr.Zero);
        GC.KeepAlive(each);
        return found;
    }
    private static List<string> Describe(IntPtr root)
    {
        List<string> lines = new List<string>();
        foreach (IntPtr hwnd in Inside(root))
        {
            if (lines.Count >= 300) { lines.Add("(more windows not listed)"); break; }
            int depth = 0;
            for (IntPtr up = GetAncestor(hwnd, GA_PARENT); up != IntPtr.Zero && up != root && depth < 30; up = GetAncestor(up, GA_PARENT)) depth++;
            string text = TextOf(hwnd);
            if (text != null && text.Length > 80) text = text.Substring(0, 80) + "...";
            lines.Add(new String('.', depth) + ClassOf(hwnd) + " id=" + GetDlgCtrlID(hwnd) + (IsWindowVisible(hwnd) ? "" : " hidden")
                + (IsWindowEnabled(hwnd) ? "" : " disabled") + (String.IsNullOrEmpty(text) ? "" : " " + text));
        }
        return lines;
    }
    private static List<string> DescribeTopLevel()
    {
        List<string> lines = new List<string>();
        foreach (IntPtr hwnd in TopLevel()) lines.Add(ClassOf(hwnd) + (IsWindowVisible(hwnd) ? "" : " hidden") + (IsWindowEnabled(hwnd) ? "" : " disabled") + " " + TextOf(hwnd));
        return lines;
    }

    private static IntPtr FindDialog(string title)
    {
        foreach (IntPtr hwnd in TopLevel())
            if (IsWindowVisible(hwnd) && ClassOf(hwnd) == "#32770" && TextOf(hwnd) == title) return hwnd;
        return IntPtr.Zero;
    }
    // A dialog that was not there before Save was pressed: the replace prompt, or a complaint about the name.
    private static IntPtr FindNewDialog(List<IntPtr> before)
    {
        foreach (IntPtr hwnd in TopLevel())
            if (hwnd != dialog && !before.Contains(hwnd) && IsWindowVisible(hwnd) && ClassOf(hwnd) == "#32770") return hwnd;
        return IntPtr.Zero;
    }
    private static IntPtr FindButton(IntPtr root, int id)
    {
        IntPtr deeper = IntPtr.Zero;
        foreach (IntPtr hwnd in Inside(root))
        {
            if (GetDlgCtrlID(hwnd) != id || ClassOf(hwnd) != "Button") continue;
            if (GetAncestor(hwnd, GA_PARENT) == root) return hwnd;
            if (deeper == IntPtr.Zero) deeper = hwnd;
        }
        return deeper;
    }
    // The file name box is an Edit inside a ComboBox. The address bar has one too, inside a ComboBoxEx32.
    private static IntPtr FindNameBox()
    {
        IntPtr byShape = IntPtr.Zero;
        foreach (IntPtr hwnd in Inside(dialog))
        {
            if (ClassOf(hwnd) != "Edit") continue;
            if (GetDlgCtrlID(hwnd) == FILE_NAME_BOX) return hwnd;
            IntPtr combo = GetAncestor(hwnd, GA_PARENT);
            if (byShape == IntPtr.Zero && ClassOf(combo) == "ComboBox" && ClassOf(GetAncestor(combo, GA_PARENT)) != "ComboBoxEx32") byShape = hwnd;
        }
        return byShape;
    }
    private static IntPtr FindTypeList(IntPtr nameBox)
    {
        IntPtr nameCombo = nameBox == IntPtr.Zero ? IntPtr.Zero : GetAncestor(nameBox, GA_PARENT);
        foreach (IntPtr hwnd in Inside(dialog))
        {
            if (hwnd == nameCombo || ClassOf(hwnd) != "ComboBox") continue;
            if (ClassOf(GetAncestor(hwnd, GA_PARENT)) != "ComboBoxEx32") return hwnd;
        }
        return IntPtr.Zero;
    }

    // The address bar names the folder the dialog is in.
    private static IntPtr FindAddress()
    {
        foreach (IntPtr hwnd in Inside(dialog))
            if (ClassOf(hwnd) == "ToolbarWindow32" && GetDlgCtrlID(hwnd) == ADDRESS_BAR) return hwnd;
        return IntPtr.Zero;
    }

    private static IntPtr Pack(int low, int high) { return new IntPtr((long)(((uint)high << 16) | ((uint)low & 0xFFFFu))); }
    // Two ways to put a name in the file name box. notify replaces the text and then says what the box
    // says by itself when a person types. keys sends the characters one by one, to the box and nowhere
    // else. Replacing the text and saying nothing is not enough: the box shows the new name, but the
    // dialog saves the name it proposed, in the folder it opened in (seen on Windows Server 2025).
    private static void Enter(IntPtr nameBox, string text, string typing)
    {
        IntPtr ignored, combo = GetAncestor(nameBox, GA_PARENT);
        if (typing == "keys")
        {
            Send(nameBox, EM_SETSEL, IntPtr.Zero, new IntPtr(-1), SMTO_ABORTIFHUNG, 2000, out ignored);
            foreach (char c in text) Send(nameBox, WM_CHAR, new IntPtr((int)c), new IntPtr(1), SMTO_ABORTIFHUNG, 2000, out ignored);
            return;
        }
        SendWrite(nameBox, WM_SETTEXT, IntPtr.Zero, text, SMTO_ABORTIFHUNG, 2000, out ignored);
        IntPtr above = GetAncestor(combo, GA_PARENT);
        Send(nameBox, EM_SETMODIFY, new IntPtr(1), IntPtr.Zero, SMTO_ABORTIFHUNG, 2000, out ignored);
        Send(combo, WM_COMMAND, Pack(GetDlgCtrlID(nameBox), EN_UPDATE), nameBox, SMTO_ABORTIFHUNG, 2000, out ignored);
        Send(combo, WM_COMMAND, Pack(GetDlgCtrlID(nameBox), EN_CHANGE), nameBox, SMTO_ABORTIFHUNG, 2000, out ignored);
        Send(above, WM_COMMAND, Pack(GetDlgCtrlID(combo), CBN_EDITUPDATE), combo, SMTO_ABORTIFHUNG, 2000, out ignored);
        Send(above, WM_COMMAND, Pack(GetDlgCtrlID(combo), CBN_EDITCHANGE), combo, SMTO_ABORTIFHUNG, 2000, out ignored);
    }

    // Presses one button of a prompt, gentlest way first, and names the way the prompt went away on.
    private static string Answer(IntPtr prompt, int id)
    {
        IntPtr button = FindButton(prompt, id), ignored;
        Send(prompt, TDM_CLICK_BUTTON, new IntPtr(id), IntPtr.Zero, SMTO_ABORTIFHUNG, 2000, out ignored);
        if (WaitFor(delegate { return Gone(prompt); }, 2500)) return "TDM_CLICK_BUTTON";
        Post(prompt, WM_COMMAND, new IntPtr(id), button);
        if (WaitFor(delegate { return Gone(prompt); }, 2500)) return "WM_COMMAND";
        if (button == IntPtr.Zero) return null;
        Send(button, BM_CLICK, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 2000, out ignored);
        return WaitFor(delegate { return Gone(prompt); }, 2500) ? "BM_CLICK" : null;
    }

    public static string Run(int[] processIds, string title, string action, string path, string folder, string typing, string onPrompt, int timeoutSeconds, bool dump)
    {
        Ok = false;
        fields = new List<string>();
        family = new List<uint>();
        dialog = IntPtr.Zero;
        described = false;
        foreach (int id in processIds) family.Add((uint)id);
        string error;
        try { error = Work(title, action, path, folder, typing, onPrompt, timeoutSeconds, dump); }
        catch (Exception e) { error = e.GetType().Name + ": " + e.Message; }
        if (error != null && dialog != IntPtr.Zero && !described && IsWindow(dialog)) Put("dump", Listed(Describe(dialog)));
        if (error != null) Put("windows", Listed(DescribeTopLevel()));
        Put("error", Quote(error));
        Ok = error == null;
        return "{" + String.Join(",", fields.ToArray()) + "}";
    }

    // Returns null when the action was carried out, or one sentence saying what stopped it.
    private static string Work(string title, string action, string path, string folder, string typing, string onPrompt, int timeoutSeconds, bool dump)
    {
        bool opened = WaitFor(delegate { dialog = FindDialog(title); return dialog != IntPtr.Zero; }, timeoutSeconds * 1000);
        Put("found", Flag(opened));
        if (!opened) return "No visible dialog titled " + title + " opened within " + timeoutSeconds + " seconds.";

        IntPtr owner = GetWindow(dialog, GW_OWNER);
        Put("ownerOk", Flag(owner != IntPtr.Zero && family.Contains(ProcessOf(owner))));
        Put("ownerClass", Quote(owner == IntPtr.Zero ? null : ClassOf(owner)));

        // The dialog fills in its file name box a moment after it appears, so wait for two readings that agree.
        IntPtr nameBox = IntPtr.Zero;
        string proposed = null;
        WaitFor(delegate
        {
            nameBox = FindNameBox();
            if (nameBox == IntPtr.Zero) return false;
            string now = TextOf(nameBox);
            bool settled = !String.IsNullOrEmpty(now) && now == proposed;
            proposed = now;
            return settled;
        }, 8000);
        IntPtr typeList = FindTypeList(nameBox), save = FindButton(dialog, IDOK), cancel = FindButton(dialog, IDCANCEL);
        // The address bar is filled in once the dialog has gone to its folder. It is waited for, not required.
        IntPtr address = IntPtr.Zero;
        WaitFor(delegate { address = FindAddress(); return address != IntPtr.Zero && !String.IsNullOrEmpty(TextOf(address)); }, 3000);
        Put("defaultName", Quote(proposed));
        Put("address", Quote(address == IntPtr.Zero ? null : TextOf(address)));
        Put("nameBoxId", nameBox == IntPtr.Zero ? "null" : GetDlgCtrlID(nameBox).ToString());
        Put("fileType", Quote(typeList == IntPtr.Zero ? null : TextOf(typeList)));
        Put("saveButton", Quote(save == IntPtr.Zero ? null : TextOf(save)));
        Put("cancelButton", Quote(cancel == IntPtr.Zero ? null : TextOf(cancel)));
        if (dump) { Put("dump", Listed(Describe(dialog))); described = true; }

        if (action == "cancel")
        {
            // A prompt left over from a Save holds the dialog until it has an answer, so it gets one first.
            // Only a prompt that this dialog owns is answered. Any other dialog of the app is left as
            // it is and counted, so that a Cancel it gets in the way of can be explained.
            int leftAlone = 0;
            foreach (IntPtr other in TopLevel())
            {
                if (other == dialog || !IsWindowVisible(other) || ClassOf(other) != "#32770") continue;
                if (!OwnedBy(other, dialog)) { leftAlone++; continue; }
                if (Answer(other, IDNO) == null && Answer(other, IDCANCEL) == null) Answer(other, IDOK);
            }
            if (leftAlone > 0) Put("otherDialogsLeftAlone", leftAlone.ToString());
            Post(dialog, WM_COMMAND, new IntPtr(IDCANCEL), cancel);
            string cancelledWith = WaitFor(delegate { return Gone(dialog); }, 5000) ? "WM_COMMAND" : null;
            if (cancelledWith == null)
            {
                Post(dialog, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                if (WaitFor(delegate { return Gone(dialog); }, 5000)) cancelledWith = "WM_CLOSE";
            }
            Put("cancelledWith", Quote(cancelledWith));
            Put("closed", Flag(cancelledWith != null));
            return cancelledWith == null ? "The dialog did not close on Cancel." : null;
        }

        if (nameBox == IntPtr.Zero) return "The dialog has no file name box that this helper knows.";
        if (action == "inspect") return null;
        if (save == IntPtr.Zero) return "The dialog has no Save button that this helper knows.";
        if (folder.Length > 0)
        {
            if (String.IsNullOrEmpty(proposed)) return "The file name box is empty, so there is no name to keep.";
            path = folder.TrimEnd('\\') + "\\" + proposed;
        }
        Put("typedPath", Quote(path));
        Put("typing", Quote(typing));
        // Save is pressed only while the box holds exactly the path that was entered, whichever way it
        // was entered. A box that completes or changes the text by itself stops the step here.
        string shown = null;
        bool typed = false;
        for (int attempt = 0; attempt < 3 && !typed; attempt++)
        {
            Enter(nameBox, path, typing);
            Thread.Sleep(300);
            shown = TextOf(nameBox);
            typed = shown == path;
        }
        Put("typed", Flag(typed));
        if (!typed) { Put("shown", Quote(shown)); return "The file name box did not keep the path it was given."; }
        // A dialog that is still settling can put its own name back, so the box is read once more before Save.
        Thread.Sleep(300);
        shown = TextOf(nameBox);
        Put("shown", Quote(shown));
        if (shown != path) return "The file name box lost the path before Save was pressed.";

        // Three ways to press Save, gentlest first. Each is tried only while the dialog is still waiting
        // for it, and the one that worked is written down.
        List<IntPtr> before = TopLevel();
        IntPtr prompt = IntPtr.Zero;
        string pressedWith = null;
        bool busyAfterPress = false;
        string[] ways = { "WM_COMMAND", "BM_CLICK", "Enter key" };
        for (int i = 0; i < ways.Length && pressedWith == null && IsWindowEnabled(dialog) && !Gone(dialog); i++)
        {
            // A second press is for a dialog that ignored the first. One still busy with it (it does not
            // answer) or that no longer shows the entered name is not pressed again.
            if (i > 0 && TextOf(nameBox) != path) { busyAfterPress = true; break; }
            IntPtr ignored;
            if (i == 0) Post(dialog, WM_COMMAND, new IntPtr(IDOK), save);
            else if (i == 1) Send(save, BM_CLICK, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 1000, out ignored);
            else
            {
                Post(nameBox, WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(0x001C0001));
                Post(nameBox, WM_KEYUP, new IntPtr(0x0D), new IntPtr(unchecked((int)0xC01C0001)));
            }
            if (WaitFor(delegate { prompt = FindNewDialog(before); return prompt != IntPtr.Zero || Gone(dialog); }, 5000)) pressedWith = ways[i];
        }
        Put("pressedWith", Quote(pressedWith));
        if (pressedWith == null && busyAfterPress) return "Save was pressed and the dialog has not been the same since, so it was not pressed again.";
        if (pressedWith == null) return IsWindowEnabled(dialog) ? "Pressing Save did nothing." : "After Save the dialog is waiting on a window this helper cannot find.";

        if (prompt == IntPtr.Zero) Put("prompt", "null");
        else
        {
            string promptTitle = TextOf(prompt);
            List<string> promptParts = Describe(prompt);
            bool ownedByDialog = GetWindow(prompt, GW_OWNER) == dialog;
            // Some Windows builds take this prompt away again without an answer, so watch it for a moment first.
            bool leftByItself = WaitFor(delegate { return Gone(prompt); }, 1500);
            string answeredWith = null;
            if (!leftByItself && onPrompt != "none") answeredWith = Answer(prompt, onPrompt == "yes" ? IDYES : IDNO);
            Put("prompt", "{" + Quote("title") + ":" + Quote(promptTitle) + "," + Quote("ownedByDialog") + ":" + Flag(ownedByDialog) + ","
                + Quote("parts") + ":" + Listed(promptParts) + "," + Quote("leftByItself") + ":" + Flag(leftByItself) + ","
                + Quote("answeredWith") + ":" + Quote(answeredWith) + "}");
            if (!leftByItself && onPrompt != "none" && answeredWith == null) return "The prompt " + promptTitle + " did not take the answer " + onPrompt + ".";
        }
        Put("closed", Flag(WaitFor(delegate { return Gone(dialog); }, 5000)));
        return null;
    }
}
'@

try {
  if ($Action -eq 'save' -and [bool]$Path -eq [bool]$Folder) { throw '-Action save needs -Path or -Folder, and only one of them.' }
  # The app's own processes: the one named, and whatever it started. A process id can be handed out
  # again after its owner exits, so a child only counts when it is not older than its parent.
  $all = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, ParentProcessId, CreationDate)
  $root = $all | Where-Object { $_.ProcessId -eq $ProcessId } | Select-Object -First 1
  if (-not $root) { throw "Process $ProcessId is not running." }
  $family = New-Object 'System.Collections.Generic.List[object]'
  $family.Add($root)
  for ($i = 0; $i -lt $family.Count; $i++) {
    foreach ($process in $all) {
      if ($process.ParentProcessId -ne $family[$i].ProcessId -or $process.ProcessId -eq $process.ParentProcessId) { continue }
      if ($process.CreationDate -lt $family[$i].CreationDate) { continue }
      if (-not ($family | Where-Object { $_.ProcessId -eq $process.ProcessId })) { $family.Add($process) }
    }
  }
  [int[]]$ids = @($family | ForEach-Object { [int]$_.ProcessId })
  Add-Type -TypeDefinition $source -Language CSharp -IgnoreWarnings
  $result = [LiminalNativeDialog]::Run($ids, $Title, $Action, $Path, $Folder, $Typing, $OnPrompt, $TimeoutSeconds, [bool]$Dump)
  [Console]::Out.WriteLine('NATIVE-DIALOG ' + $result)
  if ([LiminalNativeDialog]::Ok) { exit 0 } else { exit 1 }
} catch {
  $message = (("$_" -replace '[^\x20-\x7E]', '?') -replace '["\\]', "'")
  [Console]::Out.WriteLine('NATIVE-DIALOG {"found":false,"error":"The helper stopped: ' + $message + '"}')
  exit 2
}
