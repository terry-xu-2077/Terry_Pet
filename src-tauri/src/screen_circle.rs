use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::Serialize;

const SIDE: usize = 320;
pub const MAX_TEXTURE_SIZE: usize = 192;

#[derive(Serialize)]
pub struct ScreenCircle {
    x: f64,
    y: f64,
    radius: f64,
    texture: String,
    texture_size: usize,
}

pub struct Scan {
    pub left: i32,
    pub top: i32,
    pub size: i32,
    pub min_radius: f64,
    pub max_radius: f64,
    pub excluded: Vec<(f64, f64, f64)>,
}

#[derive(Clone, Copy)]
struct Circle {
    x: usize,
    y: usize,
    r: usize,
}

fn find_circles(
    pixels: &[u8],
    min_radius: usize,
    max_radius: usize,
    eligible: impl Fn(Circle) -> bool,
) -> Vec<Circle> {
    let mut edges = Vec::new();
    let mut normals = vec![(0.0_f32, 0.0_f32); SIDE * SIDE];
    for y in 1..SIDE - 1 {
        for x in 1..SIDE - 1 {
            let at = (y * SIDE + x) * 4;
            let mut gx = 0.;
            let mut gy = 0.;
            for channel in 0..3 {
                let at = at + channel;
                let byte = |dx: isize, dy: isize| {
                    f32::from(pixels[at.wrapping_add_signed((dx + dy * SIDE as isize) * 4)])
                };
                let dx = byte(1, -1) + 2. * byte(1, 0) + byte(1, 1)
                    - byte(-1, -1)
                    - 2. * byte(-1, 0)
                    - byte(-1, 1);
                let dy = byte(-1, 1) + 2. * byte(0, 1) + byte(1, 1)
                    - byte(-1, -1)
                    - 2. * byte(0, -1)
                    - byte(1, -1);
                if dx * dx + dy * dy > gx * gx + gy * gy {
                    gx = dx;
                    gy = dy;
                }
            }
            let strength = gx.hypot(gy);
            if strength >= 92. {
                edges.push((x as f32, y as f32, gx / strength, gy / strength));
                normals[y * SIDE + x] = (gx / strength, gy / strength);
            }
        }
    }

    let angles = (0..40)
        .map(|i| {
            let angle = i as f32 * std::f32::consts::TAU / 40.;
            (angle.cos(), angle.sin())
        })
        .collect::<Vec<_>>();
    let mut votes = vec![0_u16; SIDE * SIDE];
    let mut candidates: Vec<(f32, Circle)> = Vec::with_capacity(6);
    for r in min_radius.max(6)..=max_radius.min(42) {
        votes.fill(0);
        let radius = r as f32;
        for &(x, y, gx, gy) in &edges {
            for sign in [-1., 1.] {
                let cx = (x + sign * gx * radius).round() as usize;
                let cy = (y + sign * gy * radius).round() as usize;
                if cx > r + 4 && cx + r + 4 < SIDE && cy > r + 4 && cy + r + 4 < SIDE {
                    votes[cy * SIDE + cx] += 1;
                }
            }
        }
        for (at, &count) in votes.iter().enumerate() {
            if count == 0 {
                continue;
            }
            let circle = Circle {
                x: at % SIDE,
                y: at / SIDE,
                r,
            };
            let local_votes: u32 = [-1, 0, 1]
                .iter()
                .map(|&dy| {
                    let row = at.wrapping_add_signed(dy * SIDE as isize);
                    votes[row - 1..=row + 1]
                        .iter()
                        .map(|&value| u32::from(value))
                        .sum::<u32>()
                })
                .sum();
            if local_votes < r.max(10) as u32 {
                continue;
            }
            if !eligible(circle) {
                continue;
            }
            let mut blocked_sector = false;
            let mut support = 0;
            for sector in angles.chunks_exact(5) {
                let mut local = 0;
                for &(dx, dy) in sector {
                    let sample = |d: f32| {
                        let x = (circle.x as f32 + dx * d).round() as usize;
                        let y = (circle.y as f32 + dy * d).round() as usize;
                        (y * SIDE + x) * 4
                    };
                    let inside = sample(radius - 1.8);
                    let outside = sample(radius + 2.2);
                    let radial = [-1.4_f32, -0.5, 0.5, 1.4].iter().any(|offset| {
                        let (gx, gy) = normals[sample(radius + offset) / 4];
                        (gx * dx + gy * dy).abs() >= 0.91
                    });
                    if radial
                        && (0..3).any(|i| pixels[inside + i].abs_diff(pixels[outside + i]) >= 28)
                    {
                        local += 1;
                    }
                }
                if local < 3 {
                    blocked_sector = true;
                    break;
                }
                support += local;
            }
            let score = local_votes as f32 / radius + support as f32 / 20.;
            if !blocked_sector && support >= 33 {
                let near = candidates.iter().position(|(_, previous)| {
                    previous.x.abs_diff(circle.x) <= 4 && previous.y.abs_diff(circle.y) <= 4
                });
                if let Some(index) = near {
                    if candidates[index].0 >= score {
                        continue;
                    }
                    candidates.remove(index);
                }
                let index = candidates.partition_point(|&(other, _)| other >= score);
                if index < 5 {
                    candidates.insert(index, (score, circle));
                    candidates.truncate(5);
                }
            }
        }
    }
    candidates.into_iter().map(|(_, circle)| circle).collect()
}

fn circular_edge(
    pixels: &[u8],
    side: usize,
    x: f64,
    y: f64,
    radius: f64,
    tolerance: i32,
) -> Option<(f64, f64, f64)> {
    let luma = |x: f64, y: f64| {
        let p = (y.round() as usize * side + x.round() as usize) * 4;
        [pixels[p] as f64, pixels[p + 1] as f64, pixels[p + 2] as f64]
    };
    let distance = |a: [f64; 3], b: [f64; 3]| {
        (a[0] - b[0])
            .abs()
            .max((a[1] - b[1]).abs())
            .max((a[2] - b[2]).abs())
    };
    let mut edges = Vec::with_capacity(64);
    for i in 0..64 {
        let angle = i as f64 * std::f64::consts::TAU / 64.;
        let (dy, dx) = angle.sin_cos();
        let mut peak = (0., 0.);
        for offset in -tolerance..=tolerance {
            let r = radius + f64::from(offset);
            if r < 3. {
                continue;
            }
            let sample =
                |d: f64, across: f64| luma(x + dx * d - dy * across, y + dy * d + dx * across);
            let radial = distance(sample(r - 1.35, 0.), sample(r + 1.35, 0.));
            let tangential = distance(sample(r, -1.35), sample(r, 1.35));
            if radial >= 26. && radial > tangential * 1.65 {
                let score = radial - f64::from(offset.abs()) * 1.3;
                if score > peak.0 {
                    peak = (score, r);
                }
            }
        }
        if peak.0 > 0. {
            edges.push((i, dx, dy, peak.1));
        }
    }
    if edges.len() < 57
        || (0..8).any(|sector| edges.iter().filter(|e| e.0 / 8 == sector).count() < 6)
    {
        return None;
    }
    let n = edges.len() as f64;
    let r = edges.iter().map(|e| e.3).sum::<f64>() / n;
    let shift_x = edges.iter().map(|e| e.1 * (e.3 - r)).sum::<f64>() * 2. / n;
    let shift_y = edges.iter().map(|e| e.2 * (e.3 - r)).sum::<f64>() * 2. / n;
    let mut errors = edges
        .iter()
        .map(|&(_, dx, dy, edge)| (dx * edge - shift_x).hypot(dy * edge - shift_y) - r)
        .map(f64::abs)
        .collect::<Vec<_>>();
    errors.sort_unstable_by(f64::total_cmp);
    if errors[errors.len() * 9 / 10] > (r * 0.055).max(1.6) {
        return None;
    }
    Some((x + shift_x, y + shift_y, r))
}

pub fn scan_region(scan: Scan) -> Option<ScreenCircle> {
    let pixels = capture(scan.left, scan.top, scan.size, SIDE)?;
    let step = f64::from(scan.size) / SIDE as f64;
    let x = |px: usize| f64::from(scan.left) + px as f64 * step;
    let y = |py: usize| f64::from(scan.top) + py as f64 * step;
    let candidates = find_circles(
        &pixels,
        (scan.min_radius / step).ceil() as usize,
        (scan.max_radius / step).floor() as usize,
        |circle| {
            !scan.excluded.iter().any(|&(px, py, radius)| {
                (px - x(circle.x)).hypot(py - y(circle.y)) < radius + circle.r as f64 * step
            })
        },
    );
    candidates.into_iter().find_map(|circle| {
        refine_circle(
            &scan,
            x(circle.x) + step * 0.5,
            y(circle.y) + step * 0.5,
            circle.r as f64 * step,
            step,
        )
    })
}

fn refine_circle(scan: &Scan, cx: f64, cy: f64, r: f64, step: f64) -> Option<ScreenCircle> {
    let margin = (step * 2. + 5.).ceil() as i32;
    let half = r.ceil() as i32 + margin;
    let left = cx.round() as i32 - half;
    let top = cy.round() as i32 - half;
    let side = (half * 2 + 1) as usize;
    let detail = capture(left, top, side as i32, side)?;
    let (cx, cy, radius) = circular_edge(
        &detail,
        side,
        cx - f64::from(left),
        cy - f64::from(top),
        r,
        margin - 3,
    )?;
    if radius < scan.min_radius - 1. || radius > scan.max_radius {
        return None;
    }
    let texture_size = (radius * 2.).round().clamp(16., MAX_TEXTURE_SIZE as f64) as usize;
    let mut texture = Vec::with_capacity(texture_size * texture_size * 3);
    for v in 0..texture_size {
        for u in 0..texture_size {
            let coord = |index: usize, center: f64| {
                (center + ((index as f64 + 0.5) * 2. / texture_size as f64 - 1.) * radius).round()
                    as usize
            };
            let at = (coord(v, cy) * side + coord(u, cx)) * 4;
            texture.extend_from_slice(&[detail[at + 2], detail[at + 1], detail[at]]);
        }
    }
    Some(ScreenCircle {
        x: f64::from(left) + cx,
        y: f64::from(top) + cy,
        radius,
        texture: STANDARD.encode(texture),
        texture_size,
    })
}

#[cfg(windows)]
fn capture(left: i32, top: i32, size: i32, side: usize) -> Option<Vec<u8>> {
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
                    biWidth: side as i32,
                    biHeight: -(side as i32),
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
                side as i32,
                side as i32,
                Some(screen),
                left,
                top,
                size,
                size,
                SRCCOPY,
            )
            .as_bool();
            let _ = GdiFlush();
            let result = (captured && !data.is_null())
                .then(|| std::slice::from_raw_parts(data.cast::<u8>(), side * side * 4).to_vec());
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
fn capture(_: i32, _: i32, _: i32, _: usize) -> Option<Vec<u8>> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_a_colored_disk_and_rejects_a_square_and_excluded_targets() {
        let render = |disk| {
            let mut pixels = vec![230; SIDE * SIDE * 4];
            for y in 0..SIDE {
                for x in 0..SIDE {
                    let dx = x.abs_diff(118);
                    let dy = y.abs_diff(137);
                    if if disk {
                        dx * dx + dy * dy <= 23 * 23
                    } else {
                        dx <= 23 && dy <= 23
                    } {
                        let i = (y * SIDE + x) * 4;
                        pixels[i..i + 3].copy_from_slice(&[86, 50, 181]);
                    }
                }
            }
            pixels
        };
        let pixels = render(true);
        let found = find_circles(&pixels, 10, 31, |_| true)[0];
        assert!(
            found.x.abs_diff(118) <= 1 && found.y.abs_diff(137) <= 1 && found.r.abs_diff(23) <= 1
        );
        assert!(find_circles(&render(false), 10, 31, |_| true).is_empty());
        assert!(find_circles(&pixels, 8, 18, |_| true).is_empty());
        assert!(find_circles(&pixels, 10, 31, |_| false).is_empty());
    }

    #[test]
    fn full_resolution_contour_rejects_an_oval_and_rounded_tile() {
        let side = 110;
        let render = |shape| {
            let mut pixels = vec![230; side * side * 4];
            for y in 0..side {
                for x in 0..side {
                    let dx = (x as f64 - 55.2).abs();
                    let dy = (y as f64 - 54.6).abs();
                    let inside = match shape {
                        0 => dx.hypot(dy) <= 29.,
                        1 => (dx / 32.).hypot(dy / 26.) <= 1.,
                        _ => (dx - 17.).max(0.).hypot((dy - 17.).max(0.)) <= 10.,
                    };
                    if inside {
                        pixels[(y * side + x) * 4..(y * side + x) * 4 + 3]
                            .copy_from_slice(&[90, 40, 172]);
                    }
                }
            }
            pixels
        };
        let (x, y, r) = circular_edge(&render(0), side, 54., 56., 28., 6).unwrap();
        assert!((x - 55.2).hypot(y - 54.6) < 1.8 && (r - 29.).abs() < 1.6);
        assert!(circular_edge(&render(1), side, 55., 55., 29., 7).is_none());
        assert!(circular_edge(&render(2), side, 55., 55., 29., 7).is_none());
    }
}
