; SPDX-License-Identifier: GPL-3.0-or-later
; Bộ cài HOLO Delivery - cài theo người dùng (không cần quyền Administrator)
; Build: makensis /DVERSION=0.1.5 /DSRCDIR=..\release\DeliveryHoloAI /DOUTFILE=..\release\DeliveryHoloAI-0.1.5-Setup.exe DeliveryHoloAI.nsi
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\release\DeliveryHoloAI"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\release\DeliveryHoloAI-${VERSION}-Setup.exe"
!endif
!define APPNAME "HOLO Delivery"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DeliveryHoloAI"

Name "${APPNAME} ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\DeliveryHoloAI"
InstallDirRegKey HKCU "Software\DeliveryHoloAI" "InstallDir"
BrandingText "${APPNAME} ${VERSION} - GPL-3.0-or-later"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!define MUI_ICON "..\launcher\assets\app.ico"
!define MUI_UNICON "..\launcher\assets\app.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\DeliveryHoloAI.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Mở HOLO Delivery"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${SRCDIR}\LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "LegalCopyright" "GPL-3.0-or-later"
VIAddVersionKey /LANG=${LANG_VIETNAMESE} "FileDescription" "Bo cai ${APPNAME}"

Function .onInit
  ; Nếu ứng dụng đang chạy thì yêu cầu thoát trước (dữ liệu nằm ngoài thư mục cài, không bị ghi đè)
  FindWindow $0 "" "HOLO Delivery"
  ${If} $0 <> 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "HOLO Delivery đang chạy. Hãy thoát ứng dụng (chuột phải biểu tượng ở khay hệ thống > Thoát) rồi chạy lại bộ cài."
    Abort
  ${EndIf}
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  ; Xóa bản cũ (chỉ thư mục chương trình; dữ liệu ở %LOCALAPPDATA%\DeliveryHoloAI\data được giữ nguyên)
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\runtime"
  File /r "${SRCDIR}\*.*"
  WriteRegStr HKCU "Software\DeliveryHoloAI" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\DeliveryHoloAI.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Gỡ cài đặt.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\DeliveryHoloAI.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "HOLO Delivery contributors"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\DeliveryHoloAI.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\DeliveryHoloAI"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Xóa luôn DỮ LIỆU (vận đơn, chuyến giao, xe, người gửi, đối soát) và các bản sao lưu trong $LOCALAPPDATA\DeliveryHoloAI ?$\n$\nChọn Không để giữ lại (khuyến nghị nếu bạn sẽ cài lại)." IDNO keep
    RMDir /r "$LOCALAPPDATA\DeliveryHoloAI"
  keep:
SectionEnd
