//! Gives Windows the icon in the two sizes a window has: small for the title bar and large for
//! places like Alt+Tab. Tauri only sets one, and Windows blurs it when it needs the other.
//! This happens once, at the start. On a display with another scale, Windows resizes the icon
//! until the app starts again.

use tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::WindowsAndMessaging::{
    ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_DEFAULTCOLOR, LoadImageW, SM_CXICON, SM_CXSMICON,
    SendMessageW, WM_SETICON,
};
use windows::core::{PCWSTR, Result};

pub fn set(window: HWND) -> Result<()> {
    let name = PCWSTR(WINDOWS_APP_ICON_RESOURCE_ID as usize as *const u16);
    for (kind, width) in [(ICON_SMALL, SM_CXSMICON), (ICON_BIG, SM_CXICON)] {
        // SAFETY: These calls only read the icon inside this program and hand it to our own
        // window. The window keeps it until the program ends, so it is never freed.
        unsafe {
            let size = GetSystemMetricsForDpi(width, GetDpiForWindow(window));
            let program = GetModuleHandleW(None)?;
            let icon = LoadImageW(
                Some(program.into()),
                name,
                IMAGE_ICON,
                size,
                size,
                LR_DEFAULTCOLOR,
            )?;
            SendMessageW(
                window,
                WM_SETICON,
                Some(WPARAM(kind as usize)),
                Some(LPARAM(icon.0 as isize)),
            );
        }
    }
    Ok(())
}
