// Per-user, versioned installs. Never edit the running program directory or the daemon home.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup {
    const string Name = "Oh My Paseo";
    const string App = Name + ".exe";
    static readonly string Title = Name + " R" + Build.Revision;
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", Name);
    static readonly string[] Links = new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }
        .Select(folder => Path.Combine(Environment.GetFolderPath(folder), Name + ".lnk")).ToArray();

    static void Check(bool ok, string error) {
        if (!ok) throw new InvalidOperationException(error);
    }

    static void Extract(string dir) {
        using (var data = Assembly.GetExecutingAssembly().GetManifestResourceStream("windows.zip")) {
            using (var sha = SHA256.Create()) {
                var hash = BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
                Check(hash == Build.Hash, "安装文件校验失败，请重新下载。");
            }
            data.Position = 0;
            Directory.CreateDirectory(dir);
            using (var archive = new ZipArchive(data, ZipArchiveMode.Read)) {
                foreach (var entry in archive.Entries) {
                    const string prefix = "win-unpacked/";
                    var name = entry.FullName.Replace('\\','/');
                    Check(name.StartsWith(prefix, StringComparison.Ordinal), "安装包路径不正确。");
                    if (name.EndsWith("/")) continue;
                    var file = Path.GetFullPath(Path.Combine(dir, name.Substring(prefix.Length)));
                    Check(file.StartsWith(dir + "\\", StringComparison.OrdinalIgnoreCase), "安装包目录不正确。");
                    Directory.CreateDirectory(Path.GetDirectoryName(file));
                    entry.ExtractToFile(file);
                }
            }
        }
        foreach (var file in new[]{App, "resources\\app.asar", "resources\\app-dist\\index.html", "oh-my-paseo.json"})
            Check(File.Exists(Path.Combine(dir,file)), "安装包缺少 " + file);
    }

    static Process Launch(string exe, string token) {
        var start = new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) };
        foreach (string key in start.EnvironmentVariables.Keys.Cast<string>().ToList())
            if (key.StartsWith("PASEO_", StringComparison.OrdinalIgnoreCase) || key.StartsWith("OH_MY_PASEO_", StringComparison.OrdinalIgnoreCase) ||
                key.Equals("ELECTRON_RUN_AS_NODE", StringComparison.OrdinalIgnoreCase))
                start.EnvironmentVariables.Remove(key);
        if (token != null) start.EnvironmentVariables["OH_MY_PASEO_SETUP_TOKEN"] = token;
        return Process.Start(start);
    }

    static void WaitForOldClient() {
        while (Process.GetProcessesByName(Name).Any(p => p.MainWindowHandle != IntPtr.Zero &&
            !System.Text.RegularExpressions.Regex.IsMatch(p.MainWindowTitle, @" · Preview [0-9a-f]{6}$"))) {
            if (MessageBox.Show("旧版正在运行。请等任务结束并退出日常版，再点「重试」。预览版可以保留。", Title,
                MessageBoxButtons.RetryCancel, MessageBoxIcon.Information) != DialogResult.Retry)
                throw new OperationCanceledException();
        }
    }

    static string ReadPrevious(dynamic shell) {
        string previous = null;
        foreach (var link in Links) {
            if (!File.Exists(link)) continue;
            dynamic shortcut = shell.CreateShortcut(link);
            string path = shortcut.TargetPath;
            string description = shortcut.Description;
            Check((description == Name || description.StartsWith(Name + " portable R")) &&
                String.IsNullOrEmpty(shortcut.Arguments) && String.Equals(Path.GetFileName(path),App,StringComparison.OrdinalIgnoreCase),
                "请保留或重命名已有的同名快捷方式后重试。");
            if (previous == null && File.Exists(path)) previous = path;
        }
        return previous;
    }

    static void Commit(dynamic shell, string exe) {
        var backups = Links.Select(link => File.Exists(link) ? File.ReadAllBytes(link) : null).ToArray();
        try {
            foreach (var link in Links) {
                dynamic shortcut = shell.CreateShortcut(link);
                shortcut.TargetPath = exe;
                shortcut.WorkingDirectory = Path.GetDirectoryName(exe);
                shortcut.Description = Name + " portable R" + Build.Revision;
                shortcut.IconLocation = exe + ",0";
                shortcut.Save();
                Check(shell.CreateShortcut(link).TargetPath == exe, "快捷方式写入失败。");
            }
        } catch {
            for (int i = 0; i < Links.Length; i++) {
                if (backups[i] == null) File.Delete(Links[i]); else File.WriteAllBytes(Links[i],backups[i]);
            }
            throw;
        }
    }

    static void Install(string[] args, Label status) {
        bool updating = args.Length == 3 && args[0] == "--apply";
        Process owner = null;
        string transfer = null;
        if (updating) {
            owner = Process.GetProcessById(Int32.Parse(args[1]));
            Check(owner.ProcessName == Name && Guid.ParseExact(args[2], "N") != Guid.Empty, "更新请求无效。");
            transfer = Path.Combine(Root, args[2]);
        } else {
            WaitForOldClient();
        }
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        string previous = ReadPrevious(shell);
        if (owner != null) previous = owner.MainModule.FileName;
        string token = Guid.NewGuid().ToString("N");
        string folder = Path.Combine(Root, "R" + Build.Revision + "-" + token.Substring(0, 12));
        string exe = Path.Combine(folder, App);
        Extract(folder);
        // Only trust a local development feed adjacent to an explicitly installed setup.
        var origin = new FileInfo(Application.ExecutablePath).Directory;
        if (!updating && origin.Name == "oh-my-paseo-r" + Build.Revision &&
            origin.Parent != null && origin.Parent.Name == "artifacts")
            File.WriteAllText(Path.Combine(folder,"local-feed.txt"), origin.Parent.FullName);
        else if (previous != null) {
            var saved = Path.Combine(Path.GetDirectoryName(previous), "local-feed.txt");
            if (File.Exists(saved)) File.Copy(saved, Path.Combine(folder,"local-feed.txt"));
        }
        if (owner != null) {
            File.WriteAllText(transfer + ".ready", "");
            status.Text = "正在确认任务状态…";
            for (int i = 0; i < 600 && !File.Exists(transfer + ".go"); i++) {
                if (File.Exists(transfer + ".cancel") || owner.HasExited) break;
                Application.DoEvents();
                Thread.Sleep(100);
            }
            bool approved = File.Exists(transfer + ".go");
            foreach (var suffix in new[]{".ready", ".go", ".cancel"}) {
                try { File.Delete(transfer + suffix); } catch (IOException) { /* The parent may still be closing the file. */ }
            }
            if (!approved) {
                Directory.Delete(folder, true);
                return;
            }
            Check(owner.WaitForExit(30000), "旧版尚未退出，已保留原版。");
        }
        status.Text = "正在启动 " + Title + "…";
        Application.DoEvents();
        Process child = null;
        try {
            child = Launch(exe, token);
            var ack = Path.Combine(folder,token + ".ok");
            for (int i = 0; i < 900 && !child.HasExited; i++) {
                if (File.Exists(ack)) {
                    File.Delete(ack);
                    Commit(shell, exe);
                    return;
                }
                Application.DoEvents();
                Thread.Sleep(100);
            }
            throw new InvalidOperationException("未能确认新版已就绪，保留旧版入口。");
        } catch {
            if (child != null && !child.HasExited) {
                child.CloseMainWindow();
                child.WaitForExit(15000);
            }
            if ((child == null || child.HasExited) && previous != null && File.Exists(previous)) Launch(previous, null);
            throw;
        }
    }

    [STAThread]
    static int Main(string[] args) {
        try {
            if (args.Length == 1 && args[0] == "--verify-only") {
                var path = Path.Combine(Path.GetTempPath(), "omp-verify-" + Guid.NewGuid().ToString("N"));
                try { Extract(path); } finally { if (Directory.Exists(path)) Directory.Delete(path,true); }
                return 0;
            }
            bool first;
            using (var mutex = new Mutex(true, @"Local\OhMyPaseoSetup", out first)) {
                if (!first) return 2;
                Application.EnableVisualStyles();
                using (var form = new Form { Text = Title, Width = 390, Height = 120, StartPosition = FormStartPosition.CenterScreen,
                        FormBorderStyle = FormBorderStyle.FixedDialog, ControlBox = false }) {
                    var label = new Label { Text = "正在校验并安装 " + Title + "…", AutoSize = true, Left = 25, Top = 28 };
                    form.Controls.Add(label);
                    form.Show();
                    Application.DoEvents();
                    Install(args, label);
                }
            }
            return 0;
        } catch (OperationCanceledException) { return 1; }
        catch (Exception ex) {
            if (args.Length == 0 || args[0] != "--verify-only")
                MessageBox.Show(ex.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
