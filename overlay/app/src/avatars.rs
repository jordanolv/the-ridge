use crate::sync::{http_agent, Notify};
use ridge_overlay_core::avatar::{decode_png, is_allowed_url, Avatar, AvatarCache, RgbaImage, MAX_AVATAR_BYTES};
use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const CACHE_CAPACITY: usize = 48;
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(10);

pub struct AvatarLoader {
    cache: AvatarCache,
    requests: Sender<(u64, String)>,
    finished: Arc<Mutex<Vec<(String, Avatar)>>>,
    generation: Arc<AtomicU64>,
}

impl AvatarLoader {
    pub fn start(notify: Notify) -> Self {
        let (requests, queue) = channel::<(u64, String)>();
        let finished = Arc::new(Mutex::new(Vec::new()));
        let generation = Arc::new(AtomicU64::new(0));
        let (done, current) = (finished.clone(), generation.clone());
        let _ = std::thread::Builder::new().name("ridge-avatars".into()).spawn(move || {
            let agent = http_agent(DOWNLOAD_TIMEOUT);
            for (wanted_in, url) in queue {
                if wanted_in != current.load(Ordering::SeqCst) {
                    continue;
                }
                let avatar = download(&agent, &url).map_or(Avatar::Failed, |image| Avatar::Ready(Arc::new(image)));
                done.lock().unwrap_or_else(|p| p.into_inner()).push((url, avatar));
                notify();
            }
        });
        Self { cache: AvatarCache::new(CACHE_CAPACITY), requests, finished, generation }
    }

    pub fn collect(&mut self) {
        let finished = std::mem::take(&mut *self.finished.lock().unwrap_or_else(|p| p.into_inner()));
        for (url, avatar) in finished {
            self.cache.set(&url, avatar);
        }
    }

    pub fn image(&mut self, url: &str) -> Option<Arc<RgbaImage>> {
        match self.cache.get(url) {
            Some(Avatar::Ready(image)) => Some(image),
            Some(Avatar::Pending | Avatar::Failed) => None,
            None => {
                self.cache.set(url, Avatar::Pending);
                let _ = self.requests.send((self.generation.load(Ordering::SeqCst), url.to_string()));
                None
            }
        }
    }

    pub fn panel_closed(&mut self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        self.cache.forget_pending();
    }
}

fn download(agent: &ureq::Agent, url: &str) -> Option<RgbaImage> {
    if !is_allowed_url(url) {
        return None;
    }
    let response = agent.get(url).call().ok()?;
    let mut bytes = Vec::new();
    response.into_reader().take(MAX_AVATAR_BYTES + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > MAX_AVATAR_BYTES {
        return None;
    }
    decode_png(&bytes)
}
