; Tauri puts this file into the script of the installer.

; The space for the side picture has another shape in every language, because it depends on the
; font. This keeps the picture from being squashed.
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight

; Asks once more before the uninstaller deletes the backups, because nothing brings them back.
; Tauri runs this before it deletes anything. Without a window there is nobody to ask, so the
; backups stay, even with /DELETEAPPDATA.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    ${If} ${Silent}
    ${OrIf} $PassiveMode = 1
      StrCpy $DeleteAppDataCheckboxState 0
    ${Else}
      ${If} $LANGUAGE = 1042 ; Korean
        StrCpy $0 "이 앱이 보관해 둔 Claude Code, Codex, Antigravity 설정 파일의 백업도 함께 지워집니다. 앱이 처음 바꾸기 전의 원본 사본도 지워지고, 되살릴 수 없습니다. 세 도구가 지금 쓰는 설정 파일은 그대로 남습니다.$\n$\n백업과 원본 사본까지 지울까요?$\n$\n예: 이 앱의 데이터 모두 지우기$\n아니요: 이 앱의 데이터 모두 남기기"
      ${Else}
        StrCpy $0 "This also deletes the app's backups of your Claude Code, Codex and Antigravity settings files, and its copies of the originals from before the first change. They can't be brought back. The settings files these tools use now stay as they are.$\n$\nDelete the backups and the copies of the originals, too?$\n$\nYes: delete all data of this app$\nNo: keep all data of this app"
      ${EndIf}
      ; Whatever happens to the question: without a clear Yes, everything stays.
      ${IfNot} ${Cmd} `MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 $0 IDYES`
        StrCpy $DeleteAppDataCheckboxState 0
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
