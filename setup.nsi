Unicode true
!include MUI2.nsh
Name "Dynamic Piece"
OutFile "build/Dynamic Piece Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Dynamic Piece"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion 0.3.0.0
VIAddVersionKey ProductName "Dynamic Piece"
VIAddVersionKey FileDescription "Dynamic Piece Kurulumu"
VIAddVersionKey FileVersion "0.3.0"
VIAddVersionKey LegalCopyright ""
!define MUI_ICON icon.ico
!define MUI_UNICON icon.ico
!define MUI_FINISHPAGE_RUN "$INSTDIR\Dynamic Piece.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE Turkish
!define UK "Software\Microsoft\Windows\CurrentVersion\Uninstall\DynamicPiece"
Section
  nsExec::Exec 'taskkill /F /IM "Dynamic Piece.exe"'
  Pop $0
  Sleep 800
  RMDir /r "$INSTDIR\resources\app"
  SetOutPath "$INSTDIR"
  File /r "build/win/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Dynamic Piece.lnk" "$INSTDIR\Dynamic Piece.exe"
  WriteRegStr HKCU "${UK}" DisplayName "Dynamic Piece"
  WriteRegStr HKCU "${UK}" DisplayIcon "$INSTDIR\Dynamic Piece.exe"
  WriteRegStr HKCU "${UK}" DisplayVersion "0.3.0"
  WriteRegStr HKCU "${UK}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UK}" NoModify 1
  WriteRegDWORD HKCU "${UK}" NoRepair 1
SectionEnd
Section Uninstall
  nsExec::Exec 'taskkill /F /IM "Dynamic Piece.exe"'
  Pop $0
  Sleep 800
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.*"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Dynamic Piece.lnk"
  DeleteRegKey HKCU "${UK}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Dynamic Piece"
SectionEnd
