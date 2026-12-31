Unicode true
!include MUI2.nsh
Name "Dynamic Piece"
OutFile "build/Dynamic Piece Guncelleme.exe"
InstallDir "$LOCALAPPDATA\Programs\Dynamic Piece"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion 0.3.0.0
VIAddVersionKey ProductName "Dynamic Piece"
VIAddVersionKey FileDescription "Dynamic Piece Güncellemesi"
VIAddVersionKey FileVersion "0.3.0"
VIAddVersionKey LegalCopyright ""
!define MUI_ICON icon.ico
!define MUI_FINISHPAGE_RUN "$INSTDIR\Dynamic Piece.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE Turkish
Section
  IfFileExists "$INSTDIR\Dynamic Piece.exe" +3
    MessageBox MB_ICONEXCLAMATION "Dynamic Piece kurulu değil. Önce Dynamic Piece Setup.exe dosyasını kur." /SD IDOK
    Abort
  nsExec::Exec 'taskkill /F /IM "Dynamic Piece.exe"'
  Pop $0
  Sleep 800
  SetOutPath "$INSTDIR\resources\app"
  File /r "build/win/resources/app/*.*"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DynamicPiece" DisplayVersion "0.3.0"
SectionEnd
