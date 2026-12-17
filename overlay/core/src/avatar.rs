use std::sync::Arc;

pub const AVATAR_URL_PREFIX: &str = "https://cdn.discordapp.com/";
pub const MAX_AVATAR_BYTES: u64 = 512 * 1024;
const MAX_SIDE: u32 = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RgbaImage {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

impl RgbaImage {
    pub fn bytes(&self) -> usize {
        self.pixels.len()
    }
}

pub fn is_allowed_url(url: &str) -> bool {
    url.starts_with(AVATAR_URL_PREFIX) && !url[AVATAR_URL_PREFIX.len()..].contains("..")
}

pub fn decode_png(bytes: &[u8]) -> Option<RgbaImage> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let header = decoder.read_header_info().ok()?;
    if header.width == 0 || header.height == 0 || header.width > MAX_SIDE || header.height > MAX_SIDE {
        return None;
    }
    let mut reader = decoder.read_info().ok()?;
    let mut buffer = vec![0; reader.output_buffer_size()?];
    let frame = reader.next_frame(&mut buffer).ok()?;
    let data = &buffer[..frame.buffer_size()];
    let pixels: Vec<u8> = match frame.color_type {
        png::ColorType::Rgba => data.to_vec(),
        png::ColorType::Rgb => data.as_chunks::<3>().0.iter().flat_map(|&[r, g, b]| [r, g, b, 255]).collect(),
        png::ColorType::GrayscaleAlpha => data.as_chunks::<2>().0.iter().flat_map(|&[g, a]| [g, g, g, a]).collect(),
        png::ColorType::Grayscale => data.iter().flat_map(|&g| [g, g, g, 255]).collect(),
        png::ColorType::Indexed => return None,
    };
    (pixels.len() == (frame.width * frame.height * 4) as usize).then_some(RgbaImage {
        width: frame.width,
        height: frame.height,
        pixels,
    })
}

#[derive(Debug, Clone)]
pub enum Avatar {
    Pending,
    Ready(Arc<RgbaImage>),
    Failed,
}

/// Least-recently-used avatars, capped in count: the panel only ever shows a few dozen, and
/// closing it must not leave an unbounded pile of decoded images in memory.
#[derive(Debug)]
pub struct AvatarCache {
    capacity: usize,
    entries: Vec<(String, Avatar)>,
}

impl AvatarCache {
    pub fn new(capacity: usize) -> Self {
        Self { capacity: capacity.max(1), entries: Vec::new() }
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    pub fn decoded_bytes(&self) -> usize {
        self.entries
            .iter()
            .map(|(_, avatar)| match avatar {
                Avatar::Ready(image) => image.bytes(),
                _ => 0,
            })
            .sum()
    }

    pub fn get(&mut self, url: &str) -> Option<Avatar> {
        let index = self.entries.iter().position(|(key, _)| key == url)?;
        let entry = self.entries.remove(index);
        let avatar = entry.1.clone();
        self.entries.push(entry);
        Some(avatar)
    }

    pub fn set(&mut self, url: &str, avatar: Avatar) {
        self.entries.retain(|(key, _)| key != url);
        self.entries.push((url.to_string(), avatar));
        while self.entries.len() > self.capacity {
            self.entries.remove(0);
        }
    }

    pub fn forget_pending(&mut self) {
        self.entries.retain(|(_, avatar)| !matches!(avatar, Avatar::Pending));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encode(width: u32, height: u32, color: png::ColorType, data: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(color);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header().unwrap().write_image_data(data).unwrap();
        out
    }

    #[test]
    fn decodes_rgb_and_rgba_avatars() {
        let rgb = decode_png(&encode(2, 1, png::ColorType::Rgb, &[255, 0, 0, 0, 0, 255])).unwrap();
        assert_eq!(rgb.pixels, vec![255, 0, 0, 255, 0, 0, 255, 255]);
        let rgba = decode_png(&encode(1, 1, png::ColorType::Rgba, &[1, 2, 3, 4])).unwrap();
        assert_eq!((rgba.width, rgba.height, rgba.pixels), (1, 1, vec![1, 2, 3, 4]));
    }

    #[test]
    fn rejects_garbage_and_oversized_images() {
        assert!(decode_png(b"<html>").is_none());
        assert!(decode_png(&encode(300, 1, png::ColorType::Grayscale, &[0; 300])).is_none());
    }

    #[test]
    fn only_fetches_from_the_discord_cdn() {
        assert!(is_allowed_url("https://cdn.discordapp.com/avatars/1/a.png?size=64"));
        assert!(!is_allowed_url("http://cdn.discordapp.com/avatars/1/a.png"));
        assert!(!is_allowed_url("https://cdn.discordapp.com.evil.fr/a.png"));
        assert!(!is_allowed_url("https://evil.fr/a.png"));
    }

    #[test]
    fn cache_is_capped_and_least_recently_used_goes_first() {
        let image = Arc::new(RgbaImage { width: 1, height: 1, pixels: vec![0; 4] });
        let mut cache = AvatarCache::new(2);
        cache.set("a", Avatar::Ready(image.clone()));
        cache.set("b", Avatar::Ready(image.clone()));
        assert!(cache.get("a").is_some());
        cache.set("c", Avatar::Ready(image));
        assert!(cache.get("b").is_none());
        assert!(cache.get("a").is_some() && cache.get("c").is_some());
        assert_eq!((cache.len(), cache.decoded_bytes()), (2, 8));
    }

    #[test]
    fn closing_the_panel_drops_pending_downloads_only() {
        let mut cache = AvatarCache::new(4);
        cache.set("pending", Avatar::Pending);
        cache.set("failed", Avatar::Failed);
        cache.forget_pending();
        assert!(cache.get("pending").is_none());
        assert!(cache.get("failed").is_some());
    }
}
