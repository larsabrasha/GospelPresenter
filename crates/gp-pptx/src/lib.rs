//! A PowerPoint deck as a slideshow's pages (docs/powerpoint-deckcraft.md, step 1, Lars 2026-11-20): every slide
//! shown, at every click of its builds, drawn by DeckCraft's libraries to the pictures a PDF's page has (a JPEG
//! fitting 1920×1080 and a thumbnail fitting 400×225, `IMAGE_VARIANTS` in packages/core/src/media.ts), so they sync
//! and show as a PDF's pages do, a hard cut between clicks. Hidden slides are left out, as a show leaves them.
use deckcraft_anim::{ShowState, Timeline};
use deckcraft_geom::Vec2;
use deckcraft_model::{Shape, ShapeId, ShapeKind};
use deckcraft_render::{Image, ParaState, RenderOpts, ShapeState};
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::{RgbImage, RgbaImage};

/// `IMAGE_VARIANTS`: the full picture's box and quality, and the thumbnail's.
const FULL: (u32, u32, u8) = (1920, 1080, 90);
const THUMB: (u32, u32, u8) = (400, 225, 80);

/// One page: the slide (from 1, as PowerPoint numbers them) and the click after which it stands (0 before the first).
pub struct Page {
    pub slide: usize,
    pub click: usize,
    pub full: Vec<u8>,
    pub thumb: Vec<u8>,
}

/// The deck's pages, and whether a slide shown has a chart, which DeckCraft draws otherwise than PowerPoint (axis
/// labels, legends): the import then suggests the PDF PowerPoint exports.
pub struct Deck {
    pub pages: Vec<Page>,
    pub charts: bool,
}

/// A shape's state once `click` clicks are done (DeckCraft's own mapping, its `canvas/preview.rs`).
fn shape_state(tl: &Timeline, id: ShapeId, click: usize) -> ShapeState {
    let a = tl.state(id, None, click, 0.0);
    ShapeState {
        visible: a.visible,
        opacity: a.opacity,
        offset: Vec2::new(a.offset_x, a.offset_y),
        scale: (a.scale_x, a.scale_y),
        rotate: a.rotate,
        clip: a.clip,
        tint: a.tint,
        paras: tl
            .paragraph_targets(id)
            .into_iter()
            .map(|p| {
                let a = tl.state(id, Some(p), click, 0.0);
                (p, ParaState { visible: a.visible, opacity: a.opacity, offset: Vec2::new(a.offset_x, a.offset_y) })
            })
            .collect(),
    }
}

fn has_chart(shapes: &[Shape]) -> bool {
    shapes.iter().any(|s| match &s.kind {
        ShapeKind::Chart(_) => true,
        ShapeKind::Group { children, .. } => has_chart(children),
        _ => false,
    })
}

/// A picture as JPEG, laid on white (a slide is opaque; a transparent edge would be black).
fn jpeg(img: &RgbaImage, quality: u8) -> Vec<u8> {
    let mut rgb = RgbImage::new(img.width(), img.height());
    for (x, y, p) in img.enumerate_pixels() {
        let a = p[3] as u32;
        let on_white = |c: u8| ((c as u32 * a + 255 * (255 - a)) / 255) as u8;
        rgb.put_pixel(x, y, image::Rgb([on_white(p[0]), on_white(p[1]), on_white(p[2])]));
    }
    let mut out = vec![];
    JpegEncoder::new_with_quality(&mut out, quality).encode_image(&rgb).expect("a JPEG of an image in memory");
    out
}

/// The size `w`×`h` fitted within `bw`×`bh`, never larger (`fitWithin` in packages/core).
fn fit(w: u32, h: u32, bw: u32, bh: u32) -> (u32, u32) {
    let s = (bw as f64 / w as f64).min(bh as f64 / h as f64).min(1.0);
    (((w as f64 * s).round() as u32).max(1), ((h as f64 * s).round() as u32).max(1))
}

fn page(img: Image, slide: usize, click: usize) -> Page {
    let rgba = RgbaImage::from_raw(img.width, img.height, img.to_straight()).expect("a picture's pixels fill it");
    let (tw, th) = fit(rgba.width(), rgba.height(), THUMB.0, THUMB.1);
    let thumb = image::imageops::resize(&rgba, tw, th, FilterType::Triangle);
    Page { slide, click, full: jpeg(&rgba, FULL.2), thumb: jpeg(&thumb, THUMB.2) }
}

/// Why a deck gives no pages.
#[derive(Debug, PartialEq)]
pub enum Refused {
    /// The file is not a deck this reads.
    Invalid(String),
    /// More pages than `max`, the clicks counted: drawing stops there.
    TooMany,
}

/// The most a deck may unpack to, its files' declared sizes in all: DeckCraft's own limit is 2 GiB, which a small
/// .pptx reaches (a file of zeros deflates a thousandfold), and a real deck's pictures and videos stay far below this.
const MAX_UNPACKED: u64 = 512 * 1024 * 1024;

/// What the zip's central directory says its files unpack to, in all; none when no end record leads to one, which
/// leaves the file for DeckCraft to refuse. Every end record found from the end is read (at most 16, as DeckCraft's
/// own check), the largest total counting: its `zip` falls back to an earlier record when one does not parse, and a
/// file must not pass here by a record it skips. ZIP64's sizes are read from its end record and extra fields.
fn declared_size(zip: &[u8]) -> Option<u64> {
    let u16_at = |at: usize| zip.get(at..at.checked_add(2)?).map(|b| u16::from_le_bytes([b[0], b[1]]));
    let u32_at = |at: usize| zip.get(at..at.checked_add(4)?).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let u64_at = |at: usize| zip.get(at..at.checked_add(8)?).and_then(|b| <[u8; 8]>::try_from(b).ok()).map(u64::from_le_bytes);
    // The central directory from `at`: each header's uncompressed size (in its ZIP64 extra field when the header's is
    // 0xFFFFFFFF), summed until the headers end.
    let directory = |mut at: usize| -> Option<u64> {
        let mut total = 0u64;
        let mut any = false;
        while zip.get(at..at + 4) == Some(b"PK\x01\x02".as_slice()) {
            let (size, name, extra, comment) = (u32_at(at + 24)?, u16_at(at + 28)?, u16_at(at + 30)?, u16_at(at + 32)?);
            let mut entry = u64::from(size);
            if size == u32::MAX {
                let (mut e, end) = (at + 46 + usize::from(name), at + 46 + usize::from(name) + usize::from(extra));
                while e + 4 <= end {
                    let (id, len) = (u16_at(e)?, usize::from(u16_at(e + 2)?));
                    if id == 1 {
                        entry = u64_at(e + 4)?;
                        break;
                    }
                    e += 4 + len;
                }
            }
            total = total.saturating_add(entry);
            any = true;
            at += 46 + usize::from(name) + usize::from(extra) + usize::from(comment);
        }
        any.then_some(total)
    };
    let mut largest = None;
    let mut end = zip.len();
    for _ in 0..16 {
        let Some(at) = zip[..end].windows(4).rposition(|w| w == b"PK\x05\x06") else { break };
        end = at;
        let (Some(total), Some(cd_size), Some(cd_offset)) = (u16_at(at + 10), u32_at(at + 12), u32_at(at + 16)) else { continue };
        let mut starts = vec![cd_offset as usize, at.saturating_sub(cd_size as usize)];
        if total == u16::MAX || cd_offset == u32::MAX {
            // ZIP64: the locator just before the record names where the ZIP64 end record is, which holds the offset.
            if let Some(locator) = at.checked_sub(20).filter(|&l| zip.get(l..l + 4) == Some(b"PK\x06\x07".as_slice())) {
                if let Some(record) = u64_at(locator + 8).and_then(|r| usize::try_from(r).ok()) {
                    starts.extend(u64_at(record + 48).and_then(|o| usize::try_from(o).ok()));
                }
            }
        }
        for found in starts.into_iter().filter_map(directory) {
            largest = largest.max(Some(found)); // None orders below any Some
        }
    }
    largest
}

/// Every slide shown at every click, at most `max` pages, or why not.
pub fn pages(pptx: &[u8], max: usize) -> Result<Deck, Refused> {
    if declared_size(pptx).is_some_and(|n| n > MAX_UNPACKED) {
        return Err(Refused::Invalid(format!("the deck unpacks to more than {} MB", MAX_UNPACKED >> 20)));
    }
    let pres = deckcraft_pptx::import(pptx).map_err(|e| Refused::Invalid(e.to_string()))?;
    // Points to pixels so the slide fits 1920×1080, as a PDF's page is drawn at the size it is shown.
    let (w, h) = (pres.slide_size.width, pres.slide_size.height);
    if !(w > 0.0 && h > 0.0) {
        return Err(Refused::Invalid("the deck has no slide size".into()));
    }
    let scale = (FULL.0 as f64 / w).min(FULL.1 as f64 / h);
    // Every page there will be, (slide, click), counted before any is drawn, so a deck of too many is refused at once.
    let shown: Vec<usize> = (0..pres.slides.len()).filter(|&i| !pres.slides[i].hidden).collect();
    let mut at = vec![];
    for &i in &shown {
        at.extend((0..=ShowState::timeline(&pres, i).steps()).map(|click| (i, click)));
        if at.len() > max {
            return Err(Refused::TooMany);
        }
    }
    let charts = shown.iter().any(|&i| has_chart(&pres.slides[i].shapes));
    // Pages drawn side by side, each thread a page at a time with a drawing of its own: DeckCraft's threads within a
    // drawing must stay off where effects use filters (RenderOpts.threads). Half the cores: the host may be
    // presenting meanwhile, and its outputs keep the rest.
    let workers = (std::thread::available_parallelism().map_or(2, |n| n.get()) / 2).clamp(1, at.len().max(1));
    let next = std::sync::atomic::AtomicUsize::new(0);
    let mut drawn: Vec<Option<Page>> = std::thread::scope(|s| {
        let threads: Vec<_> = (0..workers)
            .map(|_| {
                s.spawn(|| {
                    let mut mine = vec![];
                    loop {
                        let n = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(&(i, click)) = at.get(n) else { return mine };
                        let tl = ShowState::timeline(&pres, i);
                        let state = |id: ShapeId| shape_state(&tl, id, click);
                        let opts = RenderOpts { scale, state: Some(&state), ..Default::default() };
                        mine.push((n, page(deckcraft_render::render_slide(&pres, i, &opts), i + 1, click)));
                    }
                })
            })
            .collect();
        let mut drawn: Vec<Option<Page>> = (0..at.len()).map(|_| None).collect();
        for t in threads {
            for (n, p) in t.join().expect("a drawing thread") {
                drawn[n] = Some(p);
            }
        }
        drawn
    });
    Ok(Deck { pages: drawn.iter_mut().map(|p| p.take().expect("every page drawn")).collect(), charts })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wide_slide_fits_the_box_by_its_width() {
        assert_eq!(fit(1920, 1080, 400, 225), (400, 225));
    }

    #[test]
    fn a_small_picture_is_never_made_larger() {
        assert_eq!(fit(200, 100, 400, 225), (200, 100));
    }

    #[test]
    fn a_four_by_three_slide_fits_by_its_height() {
        assert_eq!(fit(1440, 1080, 1920, 1080), (1440, 1080));
    }

    #[test]
    fn what_is_not_a_deck_is_refused() {
        assert!(matches!(pages(b"not a zip", 100), Err(Refused::Invalid(_))));
    }

    /// A zip of one stored file, `a`, of one byte, whose central directory says it unpacks to `declared` bytes.
    fn zip_declaring(declared: u32) -> Vec<u8> {
        let mut z = vec![];
        // The local header (30 bytes, then the name and the byte), as the central directory points at it.
        z.extend(b"PK\x03\x04");
        z.extend([20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        z.extend([0; 4]); // CRC-32, unchecked here
        z.extend(1u32.to_le_bytes());
        z.extend(declared.to_le_bytes());
        z.extend([1, 0, 0, 0]);
        z.extend(b"aa");
        let cd = z.len() as u32;
        z.extend(b"PK\x01\x02");
        z.extend([20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        z.extend([0; 4]);
        z.extend(1u32.to_le_bytes());
        z.extend(declared.to_le_bytes());
        z.extend([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); // the name's length, no extra, comment or attributes
        z.extend(0u32.to_le_bytes()); // the local header's offset
        z.push(b'a');
        let cd_size = z.len() as u32 - cd;
        z.extend(b"PK\x05\x06");
        z.extend([0, 0, 0, 0, 1, 0, 1, 0]);
        z.extend(cd_size.to_le_bytes());
        z.extend(cd.to_le_bytes());
        z.extend([0, 0]);
        z
    }

    #[test]
    fn a_zip_declaring_more_than_it_may_unpack_is_refused_before_it_is_read() {
        let refused = pages(&zip_declaring(600 * 1024 * 1024), 100);

        assert_eq!(refused.err(), Some(Refused::Invalid("the deck unpacks to more than 512 MB".into())));
    }

    #[test]
    fn a_zip_declaring_little_is_left_for_deckcraft_to_read() {
        assert_eq!(declared_size(&zip_declaring(1000)), Some(1000));
    }

    /// fixtures/deck.pptx (make_deck.py): a list of three built a paragraph a click, a hidden slide, a chart.
    const DECK: &[u8] = include_bytes!("../fixtures/deck.pptx");

    #[test]
    fn each_click_of_a_build_is_a_page_and_a_hidden_slide_none() {
        let deck = pages(DECK, 100).unwrap();

        let at: Vec<(usize, usize)> = deck.pages.iter().map(|p| (p.slide, p.click)).collect();
        assert_eq!(at, vec![(1, 0), (1, 1), (1, 2), (1, 3), (3, 0)]);
    }

    #[test]
    fn a_real_decks_unpacked_size_is_read_from_its_central_directory() {
        assert!(declared_size(DECK).is_some_and(|n| n > DECK.len() as u64 && n < MAX_UNPACKED));
    }

    #[test]
    fn a_deck_with_a_chart_says_so() {
        assert!(pages(DECK, 100).unwrap().charts);
    }

    #[test]
    fn drawing_stops_at_the_most_pages_taken() {
        assert_eq!(pages(DECK, 4).err(), Some(Refused::TooMany));
    }

    #[test]
    fn a_deck_of_exactly_the_most_pages_is_taken() {
        assert_eq!(pages(DECK, 5).unwrap().pages.len(), 5);
    }

    #[test]
    fn a_page_is_a_full_picture_and_a_thumbnail_as_a_pdfs_page() {
        let deck = pages(DECK, 100).unwrap();

        let size = |b: &[u8]| { let i = image::load_from_memory(b).unwrap(); (i.width(), i.height()) };
        assert_eq!((size(&deck.pages[0].full), size(&deck.pages[0].thumb)), ((1920, 1080), (400, 225)));
    }
}
