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
