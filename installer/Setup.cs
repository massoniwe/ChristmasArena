using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Program
{
    public const string Owner = "massoniwe", Repo = "ChristmasArena", Branch = "main";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\ChristmasArena";
    public static string AppDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ChristmasArena");
    public static bool NoShortcuts, NoLaunch, Auto;
    public static string Mode = "setup";

    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
        for (int i = 0; i < args.Length; i++)
        {
            switch (args[i])
            {
                case "--play": Mode = "play"; break;
                case "--uninstall": Mode = "uninstall"; break;
                case "--silent": Mode = "silent"; break;
                case "--auto": Auto = true; break;
                case "--no-shortcuts": NoShortcuts = true; break;
                case "--no-launch": NoLaunch = true; break;
                case "--dir": if (i + 1 < args.Length) AppDir = Path.GetFullPath(args[++i]); break;
            }
        }
        if (Mode == "uninstall") return Uninstall();
        if (Mode == "silent")
        {
            bool changed;
            string err = Run(null, out changed);
            if (err != null) return 1;
            Finish();
            return 0;
        }
        Application.EnableVisualStyles();
        Application.Run(new MainForm());
        return 0;
    }

    static string Get(string url, string accept)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.UserAgent = "ChristmasArena-Installer";
        req.Timeout = 15000;
        if (accept != null) req.Accept = accept;
        using (var r = req.GetResponse())
        using (var s = new StreamReader(r.GetResponseStream()))
            return s.ReadToEnd().Trim();
    }

    // API у GitHub без токена ограничен 60 запросами в час на IP, поэтому есть запасной вариант — atom-лента коммитов.
    static string LatestSha()
    {
        try
        {
            string s = Get("https://api.github.com/repos/" + Owner + "/" + Repo + "/commits/" + Branch, "application/vnd.github.sha");
            if (s.Length == 40) return s;
        }
        catch { }
        try
        {
            string feed = Get("https://github.com/" + Owner + "/" + Repo + "/commits/" + Branch + ".atom", null);
            var m = System.Text.RegularExpressions.Regex.Match(feed, "Grit::Commit/([0-9a-f]{40})");
            if (m.Success) return m.Groups[1].Value;
        }
        catch { }
        return null;
    }

    static void Download(string url, string file, Action<int> prog)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.UserAgent = "ChristmasArena-Installer";
        req.Timeout = 30000;
        using (var r = (HttpWebResponse)req.GetResponse())
        using (var s = r.GetResponseStream())
        using (var f = File.Create(file))
        {
            long total = r.ContentLength, got = 0;
            var buf = new byte[65536];
            int n;
            while ((n = s.Read(buf, 0, buf.Length)) > 0)
            {
                f.Write(buf, 0, n);
                got += n;
                if (total > 0 && prog != null) prog((int)(got * 100 / total));
            }
        }
    }

    public static string InstalledVersion()
    {
        try { return File.ReadAllText(Path.Combine(AppDir, "version.txt")).Trim(); } catch { return null; }
    }

    public static bool IsInstalled()
    {
        return File.Exists(Path.Combine(AppDir, "index3d.html"));
    }

    // Возвращает null при успехе, иначе текст ошибки.
    public static string Run(Action<string, int> rep, out bool changed)
    {
        changed = false;
        if (rep == null) rep = delegate { };
        try
        {
            rep("Проверяю последнюю версию на GitHub…", 0);
            string latest = LatestSha();

            if (latest != null && latest == InstalledVersion() && IsInstalled())
            {
                rep("Установлена последняя версия.", 100);
                return null;
            }

            Directory.CreateDirectory(AppDir);
            string tmp = Path.Combine(Path.GetTempPath(), "ChristmasArena-" + Guid.NewGuid().ToString("N") + ".zip");
            try
            {
                rep("Скачиваю игру…", 0);
                Download("https://github.com/" + Owner + "/" + Repo + "/archive/refs/heads/" + Branch + ".zip", tmp,
                    delegate(int p) { rep("Скачиваю игру… " + p + "%", p); });

                rep("Устанавливаю…", 100);
                string keepExe = Path.Combine(AppDir, "ChristmasArena.exe");
                foreach (string e in Directory.GetFileSystemEntries(AppDir))
                {
                    if (string.Equals(e, keepExe, StringComparison.OrdinalIgnoreCase)) continue;
                    try
                    {
                        if (Directory.Exists(e)) Directory.Delete(e, true); else File.Delete(e);
                    }
                    catch { }
                }
                string root = AppDir.TrimEnd('\\') + "\\";
                using (var zip = ZipFile.OpenRead(tmp))
                {
                    foreach (var entry in zip.Entries)
                    {
                        if (string.IsNullOrEmpty(entry.Name)) continue;
                        int slash = entry.FullName.IndexOf('/');
                        if (slash < 0) continue;
                        string rel = entry.FullName.Substring(slash + 1);
                        if (rel.StartsWith("installer/", StringComparison.OrdinalIgnoreCase)) continue;
                        string dest = Path.GetFullPath(Path.Combine(AppDir, rel.Replace('/', '\\')));
                        if (!dest.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                        Directory.CreateDirectory(Path.GetDirectoryName(dest));
                        entry.ExtractToFile(dest, true);
                    }
                }
                if (!IsInstalled()) return "В архиве не найден файл игры (index3d.html).";
                if (latest != null) File.WriteAllText(Path.Combine(AppDir, "version.txt"), latest);
                changed = true;
            }
            finally
            {
                try { File.Delete(tmp); } catch { }
            }
            rep("Готово.", 100);
            return null;
        }
        catch (Exception ex)
        {
            return ex.Message;
        }
    }

    // Копирует установщик в папку игры, создаёт ярлыки и запись для «Установка и удаление программ».
    public static void Finish()
    {
        string exe = Path.Combine(AppDir, "ChristmasArena.exe");
        try
        {
            if (!string.Equals(Application.ExecutablePath, exe, StringComparison.OrdinalIgnoreCase))
                File.Copy(Application.ExecutablePath, exe, true);
        }
        catch { }
        if (NoShortcuts) return;
        try
        {
            MakeShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Christmas Arena.lnk"), exe);
            MakeShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Christmas Arena.lnk"), exe);
        }
        catch { }
        try
        {
            using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                k.SetValue("DisplayName", "Christmas Arena");
                k.SetValue("DisplayIcon", exe);
                k.SetValue("Publisher", Owner);
                k.SetValue("InstallLocation", AppDir);
                k.SetValue("UninstallString", "\"" + exe + "\" --uninstall");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }
        catch { }
    }

    static void MakeShortcut(string path, string exe)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        dynamic sh = Activator.CreateInstance(t);
        dynamic lnk = sh.CreateShortcut(path);
        lnk.TargetPath = exe;
        lnk.Arguments = "--play";
        lnk.WorkingDirectory = AppDir;
        lnk.IconLocation = exe + ",0";
        lnk.Description = "Летающие сани: подарки-бомбы (автообновление с GitHub)";
        lnk.Save();
    }

    public static void Launch()
    {
        var psi = new ProcessStartInfo(Path.Combine(AppDir, "index3d.html"));
        psi.UseShellExecute = true;
        Process.Start(psi);
    }

    static int Uninstall()
    {
        if (MessageBox.Show("Удалить Christmas Arena с этого компьютера?", "Christmas Arena", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            return 0;
        foreach (var dir in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs })
        {
            try { File.Delete(Path.Combine(Environment.GetFolderPath(dir), "Christmas Arena.lnk")); } catch { }
        }
        try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); } catch { }
        try
        {
            var psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \"" + AppDir + "\"");
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            psi.UseShellExecute = false;
            Process.Start(psi);
        }
        catch { }
        MessageBox.Show("Игра удалена.", "Christmas Arena", MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }
}

class MainForm : Form
{
    Label title, status;
    ProgressBar bar;
    Button action, close;
    CheckBox desk;
    bool done;

    public MainForm()
    {
        bool play = Program.Mode == "play";
        Text = "Christmas Arena";
        ClientSize = new Size(480, 230);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10f);
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

        title = new Label { Text = "🎅 Christmas Arena", Font = new Font("Segoe UI", 16f, FontStyle.Bold), Left = 20, Top = 16, Width = 440, Height = 34 };
        status = new Label
        {
            Left = 20, Top = 60, Width = 440, Height = 40,
            Text = play ? "Проверяю обновления…" : "Установщик скачает последнюю версию игры с GitHub (" + Program.Owner + "/" + Program.Repo + ")."
        };
        bar = new ProgressBar { Left = 20, Top = 108, Width = 440, Height = 18, Style = ProgressBarStyle.Continuous };
        desk = new CheckBox { Text = "Создать ярлык на рабочем столе", Left = 20, Top = 138, Width = 300, Checked = true, Visible = !play };
        action = new Button { Text = "Установить", Left = 270, Top = 180, Width = 100, Height = 32, Visible = !play };
        close = new Button { Text = "Закрыть", Left = 380, Top = 180, Width = 80, Height = 32, Visible = !play };
        action.Click += delegate { OnAction(); };
        close.Click += delegate { Close(); };
        Controls.AddRange(new Control[] { title, status, bar, desk, action, close });

        Shown += delegate
        {
            if (play || Program.Auto) StartWork();
        };
    }

    void OnAction()
    {
        if (done)
        {
            Program.Launch();
            Close();
            return;
        }
        StartWork();
    }

    void SetStatus(string text, int pct)
    {
        BeginInvoke((Action)delegate
        {
            status.Text = text;
            if (pct >= 0) bar.Value = Math.Min(100, pct);
        });
    }

    void StartWork()
    {
        action.Enabled = false;
        desk.Enabled = false;
        var t = new Thread(delegate()
        {
            bool changed;
            string err = Program.Run(SetStatus, out changed);
            if (Program.Mode != "play" && err == null)
            {
                if (!desk.Checked) Program.NoShortcuts = true;
                Program.Finish();
            }
            BeginInvoke((Action)delegate { WorkDone(err); });
        });
        t.IsBackground = true;
        t.Start();
    }

    void WorkDone(string err)
    {
        bool play = Program.Mode == "play";
        if (play)
        {
            if (err != null && !Program.IsInstalled())
            {
                MessageBox.Show("Не удалось скачать игру: " + err, "Christmas Arena", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            else if (!Program.NoLaunch) Program.Launch();
            Close();
            return;
        }
        if (err != null)
        {
            status.Text = "Ошибка: " + err;
            action.Text = "Повторить";
            action.Enabled = true;
            desk.Enabled = true;
            if (Program.Auto) { Environment.ExitCode = 1; Close(); }
            return;
        }
        bar.Value = 100;
        string v = Program.InstalledVersion();
        status.Text = "Игра установлена" + (v != null ? " (версия " + v.Substring(0, 7) + ")" : "") + ".\nПри каждом запуске с ярлыка она сама обновится с GitHub.";
        done = true;
        action.Text = "Играть";
        action.Enabled = true;
        if (Program.Auto)
        {
            var timer = new System.Windows.Forms.Timer { Interval = 1500 };
            timer.Tick += delegate { timer.Stop(); Close(); };
            timer.Start();
        }
    }
}
