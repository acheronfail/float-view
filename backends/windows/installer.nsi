Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID zlib

!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh

!define AppId "fail.acheron.floatview"
!define Registration "Software\Microsoft\Windows\CurrentVersion\Uninstall\${AppId}"
!define Identity "Software\Classes\AppUserModelId\${AppId}"
!define Location "$LOCALAPPDATA\Programs\Float View"

Name "Float View"
OutFile "${Output}"
InstallDir "${Location}"
VIProductVersion "${MarketingVersion}"
VIFileVersion "${FileVersion}"
VIAddVersionKey "ProductName" "Float View"
VIAddVersionKey "ProductVersion" "${Version}"
VIAddVersionKey "FileVersion" "${Build}"
VIAddVersionKey "FileDescription" "Float View Setup"
VIAddVersionKey "LegalCopyright" "Float View contributors"

!define MUI_ICON "..\core\windows-host\FloatView.ico"
!define MUI_UNICON "..\core\windows-host\FloatView.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\FloatView.exe"
!define MUI_WELCOMEPAGE_TEXT "Install Float View ${Version} for this user. Float View needs Microsoft Edge WebView2 Runtime.$\r$\n$\r$\nIf Float View is running, choose Quit Float View from the system tray before continuing."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro StopIfRunning
  ; The desktop's session-local event outlives the window while recording.
  System::Call 'kernel32::OpenEventW(i 0x100000, i 0, w "Local\${AppId}.desktop") p.r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_OK|MB_ICONEXCLAMATION "Choose Quit Float View from the system tray, then try again." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
!macroend

Section "Float View" Main
  SectionIn RO
  !insertmacro StopIfRunning
  ; A first install has no previous registration or shortcut preference.
  ClearErrors
  SetOutPath "$INSTDIR"
  File "${Payload}\FloatView.exe"
  File "${Payload}\FloatView.png"
  File "${Payload}\LICENSE"
  File "${Payload}\NOTICE"
  File "${Payload}\THIRD_PARTY_NOTICES.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Float View.lnk" "$INSTDIR\FloatView.exe"
  WriteRegStr HKCU "${Registration}" "DisplayName" "Float View"
  WriteRegStr HKCU "${Registration}" "DisplayVersion" "${Version}"
  WriteRegStr HKCU "${Registration}" "Publisher" "Float View"
  WriteRegStr HKCU "${Registration}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${Registration}" "DisplayIcon" "$INSTDIR\FloatView.exe"
  WriteRegStr HKCU "${Registration}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${Registration}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${Registration}" "NoModify" 1
  WriteRegDWORD HKCU "${Registration}" "NoRepair" 1
  IfErrors 0 +3
    SetErrorLevel 1
    Abort
SectionEnd

Section /o "Desktop shortcut" Desktop
  ClearErrors
  CreateShortcut "$DESKTOP\Float View.lnk" "$INSTDIR\FloatView.exe"
  WriteRegDWORD HKCU "${Registration}" "DesktopShortcut" 1
  IfErrors 0 +3
    SetErrorLevel 1
    Abort
SectionEnd

Function .onInit
  ${IfNot} ${AtLeastWin10}
  ${OrIfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Float View requires 64-bit Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  StrCpy $INSTDIR "${Location}"
  ReadRegStr $0 HKCU "${Registration}" "InstallLocation"
  ${If} $0 != $INSTDIR
  ${AndIf} ${FileExists} "$INSTDIR\*.*"
    MessageBox MB_OK|MB_ICONSTOP "The Float View program folder is already in use." /SD IDOK
    Abort
  ${EndIf}
  ReadRegDWORD $0 HKCU "${Registration}" "DesktopShortcut"
  ${If} $0 == 1
    !insertmacro SelectSection ${Desktop}
  ${EndIf}
FunctionEnd

Function .onInstSuccess
  ${IfNot} ${SectionIsSelected} ${Desktop}
    ReadRegDWORD $0 HKCU "${Registration}" "DesktopShortcut"
    ${If} $0 == 1
      Delete "$DESKTOP\Float View.lnk"
      DeleteRegValue HKCU "${Registration}" "DesktopShortcut"
    ${EndIf}
  ${EndIf}
FunctionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Main} "Install the app and a Start menu shortcut. Recordings and settings are stored separately."
  !insertmacro MUI_DESCRIPTION_TEXT ${Desktop} "Add a shortcut to your desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  SetRegView 64
  ReadRegStr $0 HKCU "${Registration}" "InstallLocation"
  ${If} $INSTDIR != "${Location}"
  ${OrIf} $INSTDIR != $0
    SetErrorLevel 1
    Abort
  ${EndIf}
  !insertmacro StopIfRunning
  ClearErrors
  ; Remove only installed files. Never recurse into the installation or data tree.
  Delete "$INSTDIR\FloatView.exe"
  IfErrors 0 +3
    SetErrorLevel 1
    Abort
  Delete "$INSTDIR\FloatView.png"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\NOTICE"
  Delete "$INSTDIR\THIRD_PARTY_NOTICES.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Float View.lnk"
  ReadRegDWORD $0 HKCU "${Registration}" "DesktopShortcut"
  ${If} $0 == 1
    Delete "$DESKTOP\Float View.lnk"
  ${EndIf}
  ReadRegStr $0 HKCU "${Identity}" "IconUri"
  ${If} $0 == "$INSTDIR\FloatView.png"
    DeleteRegKey HKCU "${Identity}"
  ${EndIf}
  DeleteRegKey HKCU "${Registration}"
SectionEnd
