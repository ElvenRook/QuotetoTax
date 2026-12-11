; QuotetoTax Windows installer (Inno Setup 6).
;
; Build (from the repository root):
;   npm run build
;   node installer/stage.mjs --target win-x64
;   iscc installer/windows/QuotetoTax.iss /DMyAppVersion=<version>
;
; Per-user install: no admin rights, app under %LOCALAPPDATA%\Programs,
; data under %LOCALAPPDATA%\QuotetoTax (preserved on uninstall by default).

#define MyAppName "QuotetoTax"
#ifndef MyAppVersion
  #define MyAppVersion "0.0.0"
#endif
#define MyAppPublisher "QuotetoTax"
#define MyAppURL "https://github.com/ElvenRook/QuotetoTax"

[Setup]
AppId={{9B2F5C61-7A3D-4E58-8C1B-2D4E6F8A0C13}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
SourceDir=..
DefaultDirName={localappdata}\Programs\QuotetoTax
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
MinVersion=10.0.17763
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
OutputDir=out
OutputBaseFilename=QuotetoTax-Setup-{#MyAppVersion}-x64
UninstallDisplayIcon={app}\runtime\node\node.exe
UninstallDisplayName={#MyAppName}
SetupLogging=yes
DisableWelcomePage=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked

[Files]
Source: "build\win-x64\bundle\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
; Created up-front so the "data folder" shortcut and first-run setup always
; have a writable home (uninstall never deletes it unless the user says so).
Name: "{localappdata}\QuotetoTax"

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launcher\start-hidden.vbs"""; WorkingDir: "{app}"; Comment: "Open QuotetoTax"
Name: "{group}\Stop {#MyAppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launcher\stop-hidden.vbs"""; WorkingDir: "{app}"; Comment: "Stop QuotetoTax and its database"
Name: "{group}\{#MyAppName} data folder"; Filename: "{localappdata}\QuotetoTax"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launcher\start-hidden.vbs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
; Upgrades install over the running app, which would otherwise keep serving the
; build it loaded at boot. Stop it before opening the new one (no-op on a first
; install). The launcher also detects a stale build id on its own, so a failed
; stop here still gets corrected when it starts.
Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\launcher\main.mjs"" stop"; WorkingDir: "{app}"; Flags: runhidden skipifdoesntexist
Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\launcher\main.mjs"""; WorkingDir: "{app}"; Description: "Open QuotetoTax setup"; Flags: postinstall nowait runhidden skipifsilent

[UninstallRun]
Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\launcher\main.mjs"" stop"; WorkingDir: "{app}"; Flags: runhidden skipifdoesntexist; RunOnceId: "StopQuotetoTax"

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{localappdata}\QuotetoTax');
    if DirExists(DataDir) then
    begin
      if MsgBox(
        'Also delete your QuotetoTax data?' + #13#10 + #13#10 +
        'This permanently deletes quotes, invoices, attachments and the local database in:' + #13#10 +
        DataDir + #13#10 + #13#10 +
        'Choose No to keep your data (recommended).',
        mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      begin
        DelTree(DataDir, True, True, True);
      end;
    end;
  end;
end;
