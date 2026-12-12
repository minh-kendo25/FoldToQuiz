; Extend electron-builder's assisted installer; keep its upgrade/uninstall logic.
!include nsDialogs.nsh
!include LogicLib.nsh

!define MUI_LICENSEPAGE_CHECKBOX
!define MUI_LICENSEPAGE_CHECKBOX_TEXT "Tôi đã đọc thông tin trên và đồng ý với giấy phép MIT."
!define MUI_LICENSEPAGE_TEXT_TOP "FoldToQuiz miễn phí, mã nguồn mở. Chức năng offline không cần API key."
!define MUI_LICENSEPAGE_TEXT_BOTTOM "Đánh dấu ô bên dưới để tiếp tục, hoặc chọn Hủy để thoát."

!macro customHeader
  ; electron-builder lacks Vietnamese for its own assisted-install messages.
  ; Replace only those fallback strings; retain all other compiler warnings.
  !pragma warning push
  !pragma warning disable 6030
  LangString chooseInstallationOptions 1066 "Phạm vi cài đặt"
  LangString whoShouldThisApplicationBeInstalledFor 1066 "Chọn tài khoản có thể sử dụng FoldToQuiz trên máy này."
  LangString selectUserMode 1066 "Bạn muốn cài FoldToQuiz cho ai?"
  LangString onlyForMe 1066 "Chỉ tài khoản hiện tại"
  LangString forAll 1066 "Mọi người dùng trên máy này"
  LangString freshInstallForCurrent 1066 "Cài cho tài khoản hiện tại. Thông thường không cần quyền quản trị."
  LangString freshInstallForAll 1066 "Cài cho mọi người dùng. Windows có thể yêu cầu quyền quản trị."
  LangString perUserInstallExists 1066 "Đã có bản cài cho tài khoản hiện tại: "
  LangString perMachineInstallExists 1066 "Đã có bản cài cho mọi người dùng: "
  LangString reinstallUpgrade 1066 "Tiếp tục để cập nhật ứng dụng. Bộ đề và cài đặt được giữ lại."
  LangString loginWithAdminAccount 1066 "Cần tài khoản có quyền quản trị để tiếp tục lựa chọn này."
  LangString chooseUninstallationOptions 1066 "Chọn bản cài cần gỡ"
  LangString whichInstallationShouldBeRemoved 1066 "Chọn phạm vi của bản FoldToQuiz bạn muốn gỡ."
  LangString whichInstallationRemove 1066 "Bạn muốn gỡ bản cài nào?"
  LangString perUserInstall 1066 "Bản cài cho tài khoản hiện tại: "
  LangString perMachineInstall 1066 "Bản cài cho mọi người dùng: "
  LangString uninstall 1066 "Tiếp tục để gỡ ứng dụng. Bộ đề và cài đặt được giữ lại."
  LangString appRunning 1066 "FoldToQuiz đang mở. Hãy lưu bài đang làm và đóng ứng dụng trước khi tiếp tục."
  LangString appCannotBeClosed 1066 "Chưa thể đóng FoldToQuiz. Hãy đóng ứng dụng rồi thử lại."
  LangString appClosing 1066 "Đang đóng FoldToQuiz..."
  LangString installing 1066 "Đang cài đặt FoldToQuiz..."
  LangString areYouSureToUninstall 1066 "Bạn có muốn gỡ cài đặt FoldToQuiz?"
  LangString decompressionFailed 1066 "Không giải nén được bộ cài. Hãy tải lại từ trang Releases của FoldToQuiz."
  LangString uninstallFailed 1066 "Chưa thể gỡ bản cũ. Hãy đóng FoldToQuiz rồi thử lại."
  LangString x64WinRequired 1066 "FoldToQuiz cần Windows 64-bit."
  LangString win7Required 1066 "FoldToQuiz cần Windows 10/11 64-bit."
  !pragma warning pop
  BrandingText "FoldToQuiz · minh-kendo25"
  !ifdef BUILD_UNINSTALLER
    Caption "Gỡ cài đặt FoldToQuiz"
  !else
    Caption "Cài đặt FoldToQuiz ${VERSION}"
  !endif
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Chào mừng bạn đến với FoldToQuiz"
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TEXT "Biến PDF, Word và PowerPoint thành bộ đề ôn tập ngay trên máy.$\r$\n$\r$\nBộ cài sẽ giúp bạn chọn thư mục, tạo shortcut và bắt đầu sử dụng FoldToQuiz.$\r$\n$\r$\nMiễn phí · Mã nguồn mở · Giấy phép MIT$\r$\n$\r$\nPhiên bản ${VERSION} · Windows 64-bit$\r$\nPhát triển bởi minh-kendo25 và cộng đồng.$\r$\n$\r$\nChọn Tiếp tục để bắt đầu."
  !insertmacro MUI_PAGE_WELCOME
  !define MUI_PAGE_HEADER_TEXT "Giấy phép và dữ liệu của bạn"
  !define MUI_PAGE_HEADER_SUBTEXT "Đọc thông tin trước khi tiếp tục cài đặt FoldToQuiz."
!macroend

!macro customInit
  ; The updater closes Electron. Keep a visible status window through the
  ; old-version removal, extraction and shortcut registration.
  ${If} ${Silent}
  ${AndIf} ${isUpdated}
  ${AndIf} ${isForceRun}
    Banner::show /set 76 "FoldToQuiz ${VERSION}" "Đang cập nhật… / Updating…"
  ${EndIf}
  StrCpy $N2QOptionsVisited 0
  StrCpy $N2QDesktopState ${BST_CHECKED}
  StrCpy $N2QStartMenuState ${BST_CHECKED}
  ${If} ${isNoDesktopShortcut}
    StrCpy $N2QDesktopState ${BST_UNCHECKED}
  ${EndIf}
!macroend

!macro customPageAfterChangeDir
  Var /GLOBAL N2QOptionsVisited
  Var /GLOBAL N2QDesktopState
  Var /GLOBAL N2QStartMenuState
  Var /GLOBAL N2QDesktopControl
  Var /GLOBAL N2QStartMenuControl
  Page custom N2QOptionsShow N2QOptionsLeave

  Function N2QOptionsShow
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    ; Apply the stock directory normalization before showing the confirmation,
    ; rather than letting the install-files page change the displayed path later.
    Call instFilesPre
    !insertmacro MUI_HEADER_TEXT "Sẵn sàng cài đặt" "Kiểm tra thư mục và chọn cách mở FoldToQuiz."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0u 0u 300u 12u "Thư mục cài đặt"
    Pop $0
    ${NSD_CreateText} 0u 17u 300u 26u "$INSTDIR"
    Pop $0
    SendMessage $0 ${EM_SETREADONLY} 1 0
    ${NSD_CreateCheckbox} 0u 56u 300u 16u "Tạo biểu tượng trên màn hình Desktop"
    Pop $N2QDesktopControl
    ${NSD_SetState} $N2QDesktopControl $N2QDesktopState
    ${NSD_OnClick} $N2QDesktopControl N2QOptionsChanged
    ${NSD_CreateCheckbox} 0u 79u 300u 16u "Thêm FoldToQuiz vào Start Menu"
    Pop $N2QStartMenuControl
    ${NSD_SetState} $N2QStartMenuControl $N2QStartMenuState
    ${NSD_OnClick} $N2QStartMenuControl N2QOptionsChanged
    ${NSD_CreateLabel} 0u 111u 300u 36u "Không cần API key để cài đặt hoặc ôn đề offline.$\r$\nThiết lập Gemini sau trong ứng dụng.$\r$\nChọn Cài đặt để bắt đầu."
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function N2QOptionsChanged
    Pop $0
    ${NSD_GetState} $N2QDesktopControl $N2QDesktopState
    ${NSD_GetState} $N2QStartMenuControl $N2QStartMenuState
  FunctionEnd

  Function N2QOptionsLeave
    StrCpy $N2QOptionsVisited 1
    ${NSD_GetState} $N2QDesktopControl $N2QDesktopState
    ${NSD_GetState} $N2QStartMenuControl $N2QStartMenuState
  FunctionEnd
!macroend

!macro customInstall
  ${If} ${Silent}
  ${AndIf} ${isUpdated}
  ${AndIf} ${isForceRun}
    Banner::destroy
  ${EndIf}
  ; Only apply choices made interactively; silent upgrades keep standard behavior.
  ${If} $N2QOptionsVisited == 1
    ${If} $N2QDesktopState != ${BST_CHECKED}
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
    ${If} $N2QStartMenuState != ${BST_CHECKED}
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink "$appExe"
    ${EndIf}
  ${EndIf}
!macroend

!macro customFinishPage
  !define MUI_FINISHPAGE_TITLE "FoldToQuiz đã sẵn sàng!"
  !define MUI_FINISHPAGE_TEXT "Cài đặt hoàn tất. Bạn có thể bắt đầu với bộ đề mẫu hoặc thêm tài liệu của mình.$\r$\n$\r$\nKhông cần API key để đọc đề có sẵn và ôn tập offline.$\r$\n$\r$\nChọn Hoàn tất để đóng bộ cài."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Mở FoldToQuiz ngay"
  !define MUI_FINISHPAGE_RUN_FUNCTION N2QStartApp
  !insertmacro MUI_PAGE_FINISH
  Function N2QStartApp
    ; The standard install section already expands StartApp (which declares a
    ; global variable). Use its function form here to avoid declaring it twice.
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${Else}
      StrCpy $1 ""
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Gỡ cài đặt FoldToQuiz"
  !define MUI_WELCOMEPAGE_TEXT "Trình gỡ cài đặt sẽ xóa ứng dụng và các shortcut của FoldToQuiz.$\r$\n$\r$\nBộ đề, tiến độ và cài đặt trên máy được giữ lại để bạn có thể sử dụng khi cài lại.$\r$\n$\r$\nHãy đóng FoldToQuiz trước khi tiếp tục."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
