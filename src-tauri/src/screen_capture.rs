#[cfg(windows)]
pub fn capture(
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    cols: usize,
    rows: usize,
) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, COLORONCOLOR, CreateCompatibleDC, CreateDIBSection,
        DIB_RGB_COLORS, DeleteDC, DeleteObject, GdiFlush, GetDC, HGDIOBJ, ReleaseDC, SRCCOPY,
        SelectObject, SetStretchBltMode, StretchBlt,
    };
    unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return None;
        }
        let target = CreateCompatibleDC(Some(screen));
        let result = (|| {
            if target.is_invalid() {
                return None;
            }
            let info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: cols as i32,
                    biHeight: -(rows as i32),
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut data = std::ptr::null_mut();
            let bitmap =
                CreateDIBSection(Some(target), &info, DIB_RGB_COLORS, &mut data, None, 0).ok()?;
            let bitmap = HGDIOBJ(bitmap.0);
            let original = SelectObject(target, bitmap);
            let _ = SetStretchBltMode(target, COLORONCOLOR);
            let captured = StretchBlt(
                target,
                0,
                0,
                cols as i32,
                rows as i32,
                Some(screen),
                left,
                top,
                width,
                height,
                SRCCOPY,
            )
            .as_bool();
            let _ = GdiFlush();
            let result = (captured && !data.is_null())
                .then(|| std::slice::from_raw_parts(data.cast::<u8>(), cols * rows * 4).to_vec());
            let _ = SelectObject(target, original);
            let _ = DeleteObject(bitmap);
            result
        })();
        if !target.is_invalid() {
            let _ = DeleteDC(target);
        }
        ReleaseDC(None, screen);
        result
    }
}

#[cfg(not(windows))]
pub fn capture(_: i32, _: i32, _: i32, _: i32, _: usize, _: usize) -> Option<Vec<u8>> {
    None
}
