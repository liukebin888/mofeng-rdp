; ===========================================================================
;  魔程化解 · Windows Setup 安装脚本（Inno Setup 6 Unicode）
;  内测 / 演示版；发布口径不翻盘。
;  编码要求：UTF-8 with BOM（由 build-payload.cjs 之后的 fix-iss-bom.cjs 保证）。
;  编译：build-setup.bat  →  MOFENG-RDP-Setup-2.1.0.exe
; ===========================================================================
#define AppName "魔程化解"
#define AppVersion "2.1.0"
#define DefaultPort "8080"

[Setup]
AppId={{A6F3C1D2-7B4E-4C90-9D2F-3E5A1B8C6D40}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MOFENG-RDP
DefaultDirName={autopf}\MOFENG-RDP
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputDir=.
OutputBaseFilename=MOFENG-RDP-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern
UninstallFilesDir={app}\_uninstall
; 中文语言包：若编译器 Languages 目录无 ChineseSimplified.isl，改用 compiler:Default.isl

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon";    Description: "创建桌面快捷方式";              GroupDescription: "附加任务:"
Name: "importDemoSeed"; Description: "导入演示数据种子（只读副本）";  GroupDescription: "初始数据:"; Flags: unchecked

[Files]
; payload 由 build-payload.cjs 生成：注入版前端 / 后端 / 随包 node.exe / 脚本 / 指南 / 演示种子只读副本
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; 注意：payload\seed 是只读副本，绝不来自开发仓库 server/data/ 直接引用

[Dirs]
Name: "{commonappdata}\MOFENG-RDP\data"; Flags: uninsneveruninstall
Name: "{commonappdata}\MOFENG-RDP\log";  Flags: uninsneveruninstall

[Icons]
Name: "{group}\魔程化解";   Filename: "http://localhost:{#DefaultPort}/"
Name: "{group}\使用指南";   Filename: "{app}\docs\USER-GUIDE-2026-12-01.md"
Name: "{group}\启动服务";   Filename: "{app}\tools\start.bat"
Name: "{group}\停止服务";   Filename: "{app}\tools\stop.bat"
Name: "{autodesktop}\魔程化解"; Filename: "http://localhost:{#DefaultPort}/"; Tasks: desktopicon

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\init-runtime.ps1"" -CfgDir ""{commonappdata}\MOFENG-RDP"" -PayloadDir ""{app}"""; \
  Flags: runhidden; StatusMsg: "正在生成本机凭据并初始化配置..."
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\init-runtime.ps1"" -CfgDir ""{commonappdata}\MOFENG-RDP"" -PayloadDir ""{app}"" -ImportSeed"; \
  Flags: runhidden; Tasks: importDemoSeed; StatusMsg: "正在导入演示数据种子（只读副本）..."
Filename: "{app}\tools\start.bat"; Parameters: "/no-browser"; \
  Flags: runhidden; StatusMsg: "正在启动本地服务..."
Filename: "http://localhost:{#DefaultPort}/"; \
  Flags: shellexec runasoriginaluser postinstall; Description: "打开魔程化解"

[UninstallRun]
Filename: "{app}\tools\stop.bat"; Flags: runhidden; RunOnceId: "StopMofeng"
