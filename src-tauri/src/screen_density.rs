use crate::{screen_capture, Display};
use serde::Serialize;

// Keep pixel data native. Only return transition counts and one average
// background tone per visible chameleon, never a color grid or screenshot.
#[derive(Serialize)]
pub struct Density {
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    cols: usize,
    rows: usize,
    cells: Vec<u8>,
    tones: Vec<(f64, f64, [u8; 3])>,
}

const TILE: usize = 16;

pub fn scan(display: Display, chameleons: &[[f64; 3]]) -> Option<Density> {
    let (left, top) = (display.work_left, display.work_top);
    let width = display.work_right - left;
    let height = display.work_bottom - top;
    if width <= 0 || height <= 0 {
        return None;
    }
    let pitch = 32.0 * display.scale.max(1.0);
    let cols = ((width as f64 / pitch).ceil() as usize).clamp(1, 120);
    let rows = ((height as f64 / pitch).ceil() as usize).clamp(1, 84);
    let pixels = screen_capture::capture(left, top, width, height, cols * TILE, rows * TILE)?;
    let cells = classify(&pixels, cols, rows);
    let tones = chameleons
        .iter()
        .filter_map(|&[x, y, scale]| {
            let u = (x - f64::from(left)) / f64::from(width);
            let v = (y - f64::from(top)) / f64::from(height);
            if !(0.0..1.0).contains(&u) || !(0.0..1.0).contains(&v) {
                return None;
            }
            let dx = f64::from(width) / (cols * TILE) as f64;
            let dy = f64::from(height) / (rows * TILE) as f64;
            let rgb = ambient(
                &pixels,
                cols * TILE,
                [u * (cols * TILE) as f64, v * (rows * TILE) as f64],
                [scale / dx, scale / dy],
            )?;
            Some((x, y, rgb))
        })
        .collect();
    Some(Density {
        left,
        top,
        width,
        height,
        cols,
        rows,
        cells,
        tones,
    })
}

// Sample around the silhouette so compositors that include the overlay
// cannot feed the pet's own colors back into the next transition.
fn ambient(pixels: &[u8], width: usize, [cx, cy]: [f64; 2], [sx, sy]: [f64; 2]) -> Option<[u8; 3]> {
    let mut sums = [0u32; 3];
    let mut count = 0;
    let rows = pixels.len() / (4 * width);
    for radius in [58., 66., 74.] {
        for i in 0..48 {
            let angle = std::f64::consts::TAU * f64::from(i) / 48.;
            let x = (cx + sx * radius * angle.cos()).floor();
            let y = (cy + sy * radius * angle.sin() * 0.76).floor();
            if x < 0. || y < 0. || x >= width as f64 || y >= rows as f64 {
                continue;
            }
            let at = 4 * (y as usize * width + x as usize);
            for k in 0..3 {
                sums[k] += u32::from(pixels[at + 2 - k]);
            }
            count += 1;
        }
    }
    (count > 0).then(|| sums.map(|v| ((v + count / 2) / count) as u8))
}

fn classify(pixels: &[u8], cols: usize, rows: usize) -> Vec<u8> {
    let stride = cols * TILE * 4;
    let edge = |i: usize, j: usize| {
        // Maximum BGR difference catches colored glyphs even at equal luminance.
        let d = pixels[i]
            .abs_diff(pixels[j])
            .max(pixels[i + 1].abs_diff(pixels[j + 1]))
            .max(pixels[i + 2].abs_diff(pixels[j + 2]));
        match d {
            0..=9 => 0,
            10..=23 => 1,
            24..=47 => 2,
            _ => 3,
        }
    };
    let mut cells = Vec::with_capacity(cols * rows);
    for row in 0..rows {
        for col in 0..cols {
            let mut horizontal = 0u32;
            let mut vertical = 0u32;
            for y in row * TILE..(row + 1) * TILE {
                for x in col * TILE..(col + 1) * TILE {
                    let i = y * stride + x * 4;
                    if x > 0 {
                        horizontal += edge(i, i - 4);
                    }
                    if y > 0 {
                        vertical += edge(i, i - stride);
                    }
                }
            }
            // A single straight boundary is less intrusive than buttons or strokes.
            let score = (horizontal + vertical + horizontal.min(vertical)) / 2;
            cells.push(score.min(100) as u8);
        }
    }
    cells
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    #[ignore = "requires an interactive desktop, only checks geometry and score ranges"]
    fn live_desktop_grid() {
        let map = scan(
            Display {
                left: 0,
                top: 0,
                right: 640,
                bottom: 384,
                work_left: 0,
                work_top: 0,
                work_right: 640,
                work_bottom: 384,
                scale: 1.,
            },
            &[],
        )
        .expect("desktop sample");
        assert_eq!((map.cols, map.rows), (20, 12));
        assert_eq!(map.cells.len(), 240);
        assert!(map.cells.iter().all(|&d| d <= 100));
    }

    #[test]
    fn chameleon_ignores_its_center_and_clips_at_display_edges() {
        let mut pixels = [19, 61, 229, 255].repeat(200 * 200);
        for y in 76..124 {
            for x in 62..138 {
                pixels[4 * (200 * y + x)..4 * (200 * y + x) + 3].fill(0);
            }
        }
        assert_eq!(
            ambient(&pixels, 200, [100., 100.], [1., 1.]),
            Some([229, 61, 19])
        );
        assert_eq!(
            ambient(&pixels, 200, [0., 0.], [1., 1.]),
            Some([229, 61, 19])
        );
    }

    fn tile(color: impl Fn(usize, usize) -> [u8; 3]) -> u8 {
        let mut data = Vec::new();
        for y in 0..TILE {
            for x in 0..TILE {
                data.extend(color(x, y));
                data.push((x * y) as u8);
            }
        }
        classify(&data, 1, 1)[0]
    }

    #[test]
    fn uniform_fields_and_smooth_gradients_are_quiet() {
        assert_eq!(tile(|_, _| [18, 25, 33]), 0);
        assert_eq!(tile(|x, y| [255, (200 + x + y) as u8, 240]), 0);
        assert!(tile(|x, _| if x < 8 { [240; 3] } else { [10; 3] }) < 30);
    }

    #[test]
    fn distinguishes_glyphs_and_control_outlines_on_both_themes() {
        for (paper, ink) in [(248, 46), (28, 222), (52, 76)] {
            let strokes = tile(|x, y| {
                if y % 6 < 4 && x % 4 == 1 {
                    [ink; 3]
                } else {
                    [paper; 3]
                }
            });
            assert!(strokes >= 65);
        }
        let button = tile(|x, y| {
            if (2..=13).contains(&x) && (4..=11).contains(&y) {
                [75, 85, 184]
            } else {
                [184, 85, 75]
            }
        });
        assert!(button >= 70);
    }

    #[test]
    fn preserves_spatial_order_in_rectangular_grids() {
        let mut data = vec![255u8; 6 * TILE * TILE * 4];
        for y in TILE..2 * TILE {
            for x in (TILE..2 * TILE).step_by(2) {
                data[(y * 3 * TILE + x) * 4] = 0;
            }
        }
        assert_eq!(classify(&data, 3, 2), vec![0, 0, 0, 0, 100, 0]);
    }
}
