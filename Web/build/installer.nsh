; Extra steps for the Windows installer (Web/package.json → build.nsis.include).
;
; Why: when updating, the old version's uninstaller first moves its files out of the install folder. If any file is
; still in use (GBT Office or one of its helper processes still running, or a virus scan reading the files) it stops
; with "Failed to uninstall old application files. Please try running the installer again.: 2" and the update fails.

; Before anything is replaced: close every GBT Office process of this Windows user, helpers included.
!macro customInit
  nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /T /IM "GBT Office.exe" /FI "USERNAME eq %USERNAME%"`
  Pop $0
  Sleep 1500
!macroend

; If the old version still could not be removed, don't stop: the old files are back in place and the new version is
; written over them.
!macro customUnInstallCheck
  ${if} $R0 != 0
    DetailPrint `The old version was not fully removed (code $R0); installing over it.`
  ${endif}
  ClearErrors
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro customUnInstallCheck
!macroend

; Uninstaller of this and later versions: on an update, leave the files for the new version to write over instead of
; moving them all out first (that move is what fails when a file is busy). A real uninstall still removes everything.
!macro customRemoveFiles
  ${ifNot} ${isUpdated}
    SetOutPath $TEMP
    RMDir /r $INSTDIR
  ${endif}
!macroend

; "Open with" list: GBT Office is offered for PDFs, pictures, text and saved web pages (they open in a tab of its
; browser). It is only added to the list; the program that opens these files by default is not changed.
!macro gbtOpenWithType EXT
  WriteRegStr HKCU "Software\Classes\${EXT}\OpenWithProgids" "GBTOffice.Document" ""
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" "${EXT}" ""
!macroend
!macro gbtOpenWithTypeRemove EXT
  DeleteRegValue HKCU "Software\Classes\${EXT}\OpenWithProgids" "GBTOffice.Document"
!macroend
!macro customInstall
  WriteRegStr HKCU "Software\Classes\GBTOffice.Document" "" "GBT Office document"
  WriteRegStr HKCU "Software\Classes\GBTOffice.Document\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\GBTOffice.Document\shell\open" "FriendlyAppName" "GBT Office"
  WriteRegStr HKCU "Software\Classes\GBTOffice.Document\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "GBT Office"
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  !insertmacro gbtOpenWithType ".pdf"
  !insertmacro gbtOpenWithType ".htm"
  !insertmacro gbtOpenWithType ".html"
  !insertmacro gbtOpenWithType ".txt"
  !insertmacro gbtOpenWithType ".png"
  !insertmacro gbtOpenWithType ".jpg"
  !insertmacro gbtOpenWithType ".jpeg"
  !insertmacro gbtOpenWithType ".gif"
  !insertmacro gbtOpenWithType ".webp"
  !insertmacro gbtOpenWithType ".svg"
  ; tell Windows the list changed
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\GBTOffice.Document"
    DeleteRegKey HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
    !insertmacro gbtOpenWithTypeRemove ".pdf"
    !insertmacro gbtOpenWithTypeRemove ".htm"
    !insertmacro gbtOpenWithTypeRemove ".html"
    !insertmacro gbtOpenWithTypeRemove ".txt"
    !insertmacro gbtOpenWithTypeRemove ".png"
    !insertmacro gbtOpenWithTypeRemove ".jpg"
    !insertmacro gbtOpenWithTypeRemove ".jpeg"
    !insertmacro gbtOpenWithTypeRemove ".gif"
    !insertmacro gbtOpenWithTypeRemove ".webp"
    !insertmacro gbtOpenWithTypeRemove ".svg"
  ${endif}
!macroend
