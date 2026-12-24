// GoonsSetup.exe: one file that installs Goons for this person, with nothing but what every Windows 10 and 11 has.
// It is compiled by the compiler that comes with Windows (see scripts/installer.ts), so this is C# 5.
// The same source, compiled without the program inside, is Uninstall.exe.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using Microsoft.Win32;
using Path = System.IO.Path;

[assembly: AssemblyTitle("Goons Setup")]
[assembly: AssemblyProduct("Goons")]
[assembly: AssemblyVersion("0.1.0.0")]

class Options {
  public bool Silent, Remove, Purge, Desktop, NoLaunch, NoAuto; public string Dir;
  public Options(string[] a) {
    for (int i = 0; i < a.Length; i++) switch (a[i].ToLowerInvariant()) {
      case "/silent": Silent = true; break;
      case "/uninstall": Remove = true; break;
      case "/purge": Purge = true; break;
      case "/desktop": Desktop = true; break;
      case "/nolaunch": NoLaunch = true; break;
      case "/noautostart": NoAuto = true; break;
      case "/dir": if (i + 1 < a.Length) Dir = a[++i]; break;
    }
  }
}

static class Work {
  public const string KEY = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Goons";
  static string Env(Environment.SpecialFolder f) { return Environment.GetFolderPath(f); }
  public static string Usual { get { return Path.Combine(Env(Environment.SpecialFolder.LocalApplicationData), "Programs", "Goons"); } }
  public static string Home { get { return Path.Combine(Env(Environment.SpecialFolder.UserProfile), ".goons"); } }
  static string StartLink { get { return Path.Combine(Env(Environment.SpecialFolder.Programs), "Goons.lnk"); } }
  static string AutoLink { get { return Path.Combine(Env(Environment.SpecialFolder.Startup), "Goons.lnk"); } }
  static string DeskLink { get { return Path.Combine(Env(Environment.SpecialFolder.DesktopDirectory), "Goons.lnk"); } }
  static Assembly Me { get { return Assembly.GetExecutingAssembly(); } }
  public static bool HasProgram { get { return Me.GetManifestResourceInfo("program") != null; } }
  /// where Goons is now, or where it will go
  public static string Folder(Options o) {
    if (!string.IsNullOrEmpty(o.Dir)) return Path.GetFullPath(o.Dir);
    using (RegistryKey k = Registry.CurrentUser.OpenSubKey(KEY)) { string s = k == null ? null : k.GetValue("InstallLocation") as string; if (!string.IsNullOrEmpty(s) && File.Exists(Path.Combine(s, "Goons.exe"))) return s; }
    return Usual;
  }
  public static bool Installed(string dir) { return File.Exists(Path.Combine(dir, "Goons.exe")); }
  public static bool StartsAlone { get { return File.Exists(AutoLink); } }

  /// A running Goons closes itself first. What it was doing waits, and goes on with one click.
  static void Quit() {
    try {
      string r = File.ReadAllText(Path.Combine(Home, "running.json")); Match port = Regex.Match(r, "\"port\"\\s*:\\s*(\\d+)"), key = Regex.Match(r, "\"key\"\\s*:\\s*\"([^\"]+)\"");
      HttpWebRequest q = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port.Groups[1].Value + "/api/quit");
      q.Method = "POST"; q.Proxy = null; q.Timeout = 3000; q.Headers["x-goons"] = key.Groups[1].Value; byte[] b = { 123, 125 }; q.ContentLength = 2;
      using (Stream s = q.GetRequestStream()) s.Write(b, 0, 2);
      q.GetResponse().Close();
    } catch { /* it was not running */ }
  }
  /// Windows lets go of a program file a moment after the program ended
  static void Patient(Action a) { for (int i = 0; ; i++) try { a(); return; } catch (Exception e) { if (i > 60 || !(e is IOException || e is UnauthorizedAccessException)) throw; Thread.Sleep(250); } }

  static void Link(string at, string exe, string args) {
    object sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
    try {
      object l = sh.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { at }); Type t = l.GetType();
      Action<string, string> set = delegate(string k, string v) { t.InvokeMember(k, BindingFlags.SetProperty, null, l, new object[] { v }); };
      set("TargetPath", exe); set("Arguments", args); set("WorkingDirectory", Path.GetDirectoryName(exe)); set("Description", "A team of bots for the things you would rather not do");
      t.InvokeMember("Save", BindingFlags.InvokeMethod, null, l, null);
    } finally { Marshal.ReleaseComObject(sh); }
  }

  [DllImport("cabinet.dll", SetLastError = true)] static extern bool CreateDecompressor(uint algorithm, IntPtr alloc, out IntPtr handle);
  [DllImport("cabinet.dll", SetLastError = true)] static extern bool Decompress(IntPtr handle, byte[] from, UIntPtr fromSize, byte[] to, UIntPtr toSize, out UIntPtr size);
  [DllImport("cabinet.dll")] static extern bool CloseDecompressor(IntPtr handle);
  /// The program lies inside in blocks: how many bytes it has packed and unpacked, then the bytes. Windows itself unpacks them (LZMS).
  static void Unpack(string to, Action<double> step) {
    using (Stream s = Me.GetManifestResourceStream("program")) using (BinaryReader r = new BinaryReader(s)) using (FileStream o = File.Create(to)) {
      int blocks = r.ReadInt32(); IntPtr h; if (!CreateDecompressor(5, IntPtr.Zero, out h)) throw new Win32Exception();
      try {
        for (int i = 0; i < blocks; i++) {
          int full = r.ReadInt32(), packed = r.ReadInt32(); byte[] a = r.ReadBytes(packed), b = new byte[full]; UIntPtr n;
          if (a.Length != packed || !Decompress(h, a, (UIntPtr)packed, b, (UIntPtr)full, out n) || (int)n != full) throw new InvalidDataException("The installer is damaged. Please download it again.");
          o.Write(b, 0, full); step((i + 1.0) / blocks);
        }
      } finally { CloseDecompressor(h); }
    }
  }

  public static void Install(string dir, bool auto, bool desk, Action<double> step) {
    bool update = Installed(dir); Directory.CreateDirectory(dir);
    string exe = Path.Combine(dir, "Goons.exe"), next = exe + ".new", bye = Path.Combine(dir, "Uninstall.exe");
    try {
      // everything is unpacked before the old one is touched, so a full disk breaks nothing
      Unpack(next, delegate(double v) { step(v * .9); });
      Quit(); Patient(delegate { if (File.Exists(exe)) File.Delete(exe); File.Move(next, exe); });
    } catch { try { File.Delete(next); } catch { } throw; }
    using (Stream s = Me.GetManifestResourceStream("uninstall")) using (FileStream o = File.Create(bye)) s.CopyTo(o);
    Link(StartLink, exe, "");
    if (auto) Link(AutoLink, exe, "--quiet"); else if (File.Exists(AutoLink)) File.Delete(AutoLink);
    if (desk) Link(DeskLink, exe, "");
    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(KEY)) {
      k.SetValue("DisplayName", "Goons"); k.SetValue("DisplayIcon", exe); k.SetValue("DisplayVersion", Me.GetName().Version.ToString(3)); k.SetValue("Publisher", "Goons contributors"); k.SetValue("InstallLocation", dir);
      k.SetValue("UninstallString", "\"" + bye + "\""); k.SetValue("QuietUninstallString", "\"" + bye + "\" /silent"); k.SetValue("URLInfoAbout", "https://github.com/B-Bazinga/Goons");
      k.SetValue("EstimatedSize", (int)(new FileInfo(exe).Length / 1024), RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
    }
    step(1); if (update) return;
  }
  /// Only what the installer put there. The folder itself goes only when nothing else is in it.
  public static void Remove(string dir, bool purge) {
    Quit(); foreach (string f in new[] { "Goons.exe", "Goons.exe.new" }) { string p = Path.Combine(dir, f); Patient(delegate { if (File.Exists(p)) File.Delete(p); }); }
    // without a window the one that was started still waits for this one: such a file cannot be deleted, but it can be moved away
    string bye = Path.Combine(dir, "Uninstall.exe");
    if (File.Exists(bye)) try { File.Delete(bye); } catch { string d = Path.Combine(Path.GetTempPath(), "goons-setup"); Directory.CreateDirectory(d); File.Move(bye, Path.Combine(d, "old-" + DateTime.Now.Ticks + ".exe")); }
    foreach (string l in new[] { StartLink, AutoLink, DeskLink }) if (File.Exists(l)) File.Delete(l);
    try { if (Directory.Exists(dir) && Directory.GetFileSystemEntries(dir).Length == 0) Directory.Delete(dir); } catch { }
    Registry.CurrentUser.DeleteSubKeyTree(KEY, false);
    if (purge && File.Exists(Path.Combine(Home, "goons.db"))) Patient(delegate { if (Directory.Exists(Home)) Directory.Delete(Home, true); });
  }
  public static void Open(string dir) { Process.Start(new ProcessStartInfo(Path.Combine(Env(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + (File.Exists(StartLink) ? StartLink : Path.Combine(dir, "Goons.exe")) + "\"") { UseShellExecute = false }); }
  /// The part of Windows that draws the inside of the window. Windows 11 always has it.
  public static bool HasWebView {
    get {
      const string ID = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
      foreach (string p in new[] { @"SOFTWARE\WOW6432Node\", @"SOFTWARE\" }) foreach (RegistryKey root in new[] { Registry.LocalMachine, Registry.CurrentUser }) using (RegistryKey k = root.OpenSubKey(p + ID)) { string v = k == null ? null : k.GetValue("pv") as string; if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true; }
      return false;
    }
  }
}

class Setup : Window {
  static readonly Color GROUND = C("#0D1210"), PANEL = C("#161D1A"), RAISED = C("#28332E"), INK = C("#EDF3EF"), MUTED = C("#9BABA3"), CALL = C("#F0643A");
  static Color C(string s) { return (Color)ColorConverter.ConvertFromString(s); }
  static SolidColorBrush B(Color c) { return new SolidColorBrush(c); }
  readonly Options o; readonly string dir; readonly StackPanel body = new StackPanel(); readonly FontFamily head; readonly TranslateTransform tongue = new TranslateTransform(); readonly ScaleTransform eyes = new ScaleTransform(1, 1, 0, 15.5);
  bool busy;

  public Setup(Options o) {
    this.o = o; dir = Work.Folder(o); head = Head();
    Title = o.Remove ? "Remove Goons" : "Goons Setup"; Width = 560; Height = 500; WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.CanMinimize; WindowStartupLocation = WindowStartupLocation.CenterScreen;
    AllowsTransparency = true; Background = Brushes.Transparent; UseLayoutRounding = true; FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI"); FontSize = 15; Foreground = B(INK); TextOptions.SetTextFormattingMode(this, TextFormattingMode.Display);
    Grid g = new Grid(); Border frame = new Border { CornerRadius = new CornerRadius(16), Background = B(GROUND), BorderBrush = B(C("#2C3732")), BorderThickness = new Thickness(1), Child = g }; Content = frame;
    frame.MouseLeftButtonDown += delegate { try { DragMove(); } catch { } };
    Button x = Plain("Close", "M0 0L10 10M10 0L0 10"); x.HorizontalAlignment = HorizontalAlignment.Right; x.VerticalAlignment = VerticalAlignment.Top; x.Margin = new Thickness(10); x.Click += delegate { Close(); };
    Image crew = Crew(); if (crew != null) g.Children.Add(crew);
    body.Margin = new Thickness(44, 44, 44, 0); g.Children.Add(body); g.Children.Add(x);
    Closing += delegate(object s, CancelEventArgs e) { if (busy) e.Cancel = true; };
    KeyDown += delegate(object s, KeyEventArgs e) { if (e.Key == Key.Escape) Close(); };
    if (o.Remove) First2(); else First();
    Loaded += delegate { Blink(); };
  }
  static FontFamily Head() {
    try {
      string d = Path.Combine(Path.GetTempPath(), "goons-setup"); Directory.CreateDirectory(d); string f = Path.Combine(d, "head.ttf");
      using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("head")) { if (!File.Exists(f) || new FileInfo(f).Length != s.Length) using (FileStream w = File.Create(f)) s.CopyTo(w); }
      return new FontFamily(new Uri("file:///" + d.Replace('\\', '/') + "/"), "./#Goons Head");
    } catch { return new FontFamily("Segoe UI Variable Display, Segoe UI"); }
  }
  static Image Crew() {
    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("crew")) {
      if (s == null) return null;
      BitmapImage i = new BitmapImage(); i.BeginInit(); i.CacheOption = BitmapCacheOption.OnLoad; i.StreamSource = s; i.EndInit();
      Image p = new Image { Source = i, Width = 472, VerticalAlignment = VerticalAlignment.Bottom, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 0, 0, 0) }; RenderOptions.SetBitmapScalingMode(p, BitmapScalingMode.HighQuality); return p;
    }
  }
  /// the logo, the same shapes as in the app
  UIElement Mark(double z) {
    Canvas c = new Canvas { Width = 64, Height = 64 };
    c.Children.Add(new System.Windows.Shapes.Path { Data = Geometry.Parse("@HEAD@"), Fill = B(INK) });
    Canvas e = new Canvas { RenderTransform = eyes }; foreach (double at in new[] { 22.4, 35.6 }) { Rectangle r = new Rectangle { Width = 6.6, Height = 12.6, RadiusX = 3.3, RadiusY = 3.3, Fill = B(GROUND) }; Canvas.SetLeft(r, at); Canvas.SetTop(r, 9.2); e.Children.Add(r); }
    c.Children.Add(e); c.Children.Add(new System.Windows.Shapes.Path { Data = Geometry.Parse("@TONGUE@"), Fill = B(CALL), RenderTransform = tongue });
    return new Viewbox { Width = z, Height = z, Child = c, HorizontalAlignment = HorizontalAlignment.Left };
  }
  void Blink() { DoubleAnimationUsingKeyFrames a = new DoubleAnimationUsingKeyFrames { Duration = TimeSpan.FromSeconds(4.5), RepeatBehavior = RepeatBehavior.Forever }; foreach (double[] k in new[] { new[] { 0, 1.0 }, new[] { 4.2, 1 }, new[] { 4.32, .1 }, new[] { 4.45, 1 } }) a.KeyFrames.Add(new LinearDoubleKeyFrame(k[1], KeyTime.FromTimeSpan(TimeSpan.FromSeconds(k[0])))); eyes.BeginAnimation(ScaleTransform.ScaleYProperty, a); }
  void Chew(bool on) { tongue.BeginAnimation(TranslateTransform.XProperty, on ? new DoubleAnimation(-1, 4, TimeSpan.FromSeconds(.5)) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } } : new DoubleAnimation(6, 0, TimeSpan.FromSeconds(.7)) { EasingFunction = new ElasticEase { Oscillations = 2 } }); }

  TextBlock Text(string s, double z, Color c, double top) { return new TextBlock { Text = s, FontSize = z, Foreground = B(c), TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, top, 0, 0), LineHeight = z * 1.45 }; }
  TextBlock Big(string s) { TextBlock t = Text(s, 34, INK, 18); t.FontFamily = head; t.LineHeight = 38; return t; }
  static ControlTemplate Round(double r) {
    ControlTemplate t = new ControlTemplate(typeof(Button)); FrameworkElementFactory b = new FrameworkElementFactory(typeof(Border), "b"), p = new FrameworkElementFactory(typeof(ContentPresenter));
    b.SetValue(Border.CornerRadiusProperty, new CornerRadius(r)); b.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty)); b.SetValue(Border.PaddingProperty, new TemplateBindingExtension(Control.PaddingProperty)); b.SetValue(Border.BorderThicknessProperty, new Thickness(2)); b.SetValue(Border.BorderBrushProperty, Brushes.Transparent);
    p.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center); p.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center); b.AppendChild(p); t.VisualTree = b;
    Trigger over = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true }; over.Setters.Add(new Setter(UIElement.OpacityProperty, .88)); t.Triggers.Add(over);
    Trigger near = new Trigger { Property = UIElement.IsKeyboardFocusedProperty, Value = true }; near.Setters.Add(new Setter(Border.BorderBrushProperty, B(CALL), "b")); t.Triggers.Add(near); return t;
  }
  Button Do(string s, bool main, Action a) { Button b = new Button { Content = s, Template = Round(10), Background = B(main ? INK : RAISED), Foreground = B(main ? GROUND : INK), FontWeight = FontWeights.SemiBold, FontSize = 16, Padding = new Thickness(22, 10, 22, 11), Cursor = Cursors.Hand, Margin = new Thickness(0, 0, 10, 0), IsDefault = main, FocusVisualStyle = null }; b.Click += delegate { a(); }; if (main) b.Loaded += delegate { b.Focus(); }; return b; }
  Button Plain(string name, string d) { Button b = new Button { Template = Round(8), Background = Brushes.Transparent, Width = 34, Height = 34, Cursor = Cursors.Hand, FocusVisualStyle = null, Content = new System.Windows.Shapes.Path { Data = Geometry.Parse(d), Stroke = B(MUTED), StrokeThickness = 1.5, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round } }; System.Windows.Automation.AutomationProperties.SetName(b, name); return b; }
  static UIElement Row(params UIElement[] l) { StackPanel p = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 22, 0, 0) }; foreach (UIElement e in l) p.Children.Add(e); return p; }
  CheckBox Box(string s, bool on) { return new CheckBox { Content = s, IsChecked = on, Foreground = B(INK), FontSize = 14, VerticalContentAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 10, 0, 0), Cursor = Cursors.Hand }; }
  void Page(params UIElement[] l) { body.Children.Clear(); foreach (UIElement e in l) body.Children.Add(e); body.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))); }

  void First() {
    bool update = Work.Installed(dir); CheckBox auto = Box("Start with Windows, quietly beside the clock", !update || Work.StartsAlone), desk = Box("Put Goons on the desktop", o.Desktop);
    List<UIElement> l = new List<UIElement> { Mark(64), Big(update ? "The goons got better." : "Got a job?\nSend the goons."), Text(update ? "Version " + Assembly.GetExecutingAssembly().GetName().Version.ToString(3) + " replaces the one you have. Your jobs, files and settings stay as they are." : "A team of bots for the things you would rather not do. Free, open source, and only for your Windows account.", 15, MUTED, 10) };
    if (!update) { l.Add(auto); l.Add(desk); }
    l.Add(Row(Do(update ? "Update" : "Install", true, delegate { Go(auto.IsChecked == true, desk.IsChecked == true); }), Do("Not now", false, Close))); Page(l.ToArray());
  }
  void Go(bool auto, bool desk) {
    Border bar = new Border { Height = 8, CornerRadius = new CornerRadius(4), Background = B(CALL), HorizontalAlignment = HorizontalAlignment.Left, Width = 8 };
    Page(Mark(64), Big("Moving in…"), Text("Unpacking the team. This takes a few seconds.", 15, MUTED, 10), new Border { Margin = new Thickness(0, 30, 0, 0), Height = 8, CornerRadius = new CornerRadius(4), Background = B(RAISED), Child = bar }); Chew(true);
    Run(delegate { Work.Install(dir, auto, desk, delegate(double v) { Dispatcher.BeginInvoke(new Action(delegate { bar.BeginAnimation(WidthProperty, new DoubleAnimation(8 + v * 462, TimeSpan.FromMilliseconds(700)) { EasingFunction = new QuadraticEase() }); })); }); }, delegate {
      if (Work.HasWebView) Page(Mark(64), Big("The goons are in."), Text("Goons is in your Start menu. Connect the AI you already have, and give it a first job.", 15, MUTED, 10), Row(Do("Open Goons", true, delegate { Work.Open(dir); Close(); }), Do("Later", false, Close)));
      else Page(Mark(64), Big("One thing is missing."), Text("Goons is installed, but this Windows does not have WebView2 from Microsoft yet, which draws its window. Install that first, then open Goons from the Start menu.", 15, MUTED, 10), Row(Do("Get WebView2 from Microsoft", true, delegate { Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703"); }), Do("Close", false, Close)));
    });
  }
  void First2() {
    CheckBox all = Box("Also delete its memory: chats, jobs, settings and saved keys", false);
    Page(Mark(64), Big("Letting the goons go?"), Text("Goons leaves this computer. The files the goons made for you stay in the folder “Goons” in your user folder.", 15, MUTED, 10), all, Row(Do("Remove", true, delegate {
      bool purge = all.IsChecked == true; Page(Mark(64), Big("Packing up…"), Text("One moment.", 15, MUTED, 10)); Chew(true);
      Run(delegate { Work.Remove(dir, purge); }, delegate { Page(Mark(64), Big("They’re gone."), Text(purge ? "Goons and its memory are removed." : "Goons is removed. Its memory waits in the folder .goons, in case you call the team back.", 15, MUTED, 10), Row(Do("Close", true, Close))); });
    }), Do("Keep them", false, Close)));
  }
  void Run(Action work, Action then) {
    busy = true; BackgroundWorker w = new BackgroundWorker(); w.DoWork += delegate { work(); };
    w.RunWorkerCompleted += delegate(object s, RunWorkerCompletedEventArgs e) { busy = false; Chew(false); if (e.Error == null) then(); else Page(Mark(64), Big("That did not work."), Text(e.Error.Message, 15, MUTED, 10), Row(Do("Try again", true, delegate { if (o.Remove) First2(); else First(); }), Do("Close", false, Close))); };
    w.RunWorkerAsync();
  }

  [STAThread] static int Main(string[] args) {
    Options o = new Options(args); if (!Work.HasProgram) o.Remove = true;
    string dir = Work.Folder(o), me = Assembly.GetExecutingAssembly().Location;
    // a program cannot delete itself: a copy in the temporary folder does it
    if (o.Remove && string.Equals(Path.GetDirectoryName(me), dir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) {
      string d = Path.Combine(Path.GetTempPath(), "goons-setup"), copy = Path.Combine(d, "Uninstall.exe"); Directory.CreateDirectory(d); File.Copy(me, copy, true);
      Process p = Process.Start(new ProcessStartInfo(copy, "/uninstall /dir \"" + dir + "\"" + (o.Silent ? " /silent" : "") + (o.Purge ? " /purge" : "")) { UseShellExecute = false }); if (o.Silent) { p.WaitForExit(); return p.ExitCode; } return 0;
    }
    if (o.Silent) try {
      if (o.Remove) Work.Remove(dir, o.Purge); else { bool was = Work.Installed(dir); Work.Install(dir, was ? Work.StartsAlone && !o.NoAuto : !o.NoAuto, o.Desktop, delegate { }); if (!o.NoLaunch) Work.Open(dir); }
      return 0;
    } catch { return 1; }
    new Application().Run(new Setup(o)); return 0;
  }
}
