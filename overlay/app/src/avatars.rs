use crate::sync::{http_agent, send, Notify};
use ridge_overlay_core::access::Access;
use ridge_overlay_core::avatar::{decode_png, is_avatar_key, Avatar, AvatarCache, RgbaImage, MAX_AVATAR_BYTES};
use ridge_overlay_core::config::Config;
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
    pub fn start(config: Option<Config>, access: Arc<Access>, notify: Notify) -> Self {
        let (requests, queue) = channel::<(u64, String)>();
        let finished = Arc::new(Mutex::new(Vec::new()));
        let generation = Arc::new(AtomicU64::new(0));
        let (done, current) = (finished.clone(), generation.clone());
        let _ = std::thread::Builder::new().name("ridge-avatars".into()).spawn(move || {
            let agent = http_agent(DOWNLOAD_TIMEOUT);
            for (wanted_in, key) in queue {
                if wanted_in != current.load(Ordering::SeqCst) {
                    continue;
                }
                let image = config.as_ref().and_then(|config| download(&agent, config, &access, &key));
                let avatar = image.map_or(Avatar::Failed, |image| Avatar::Ready(Arc::new(image)));
                done.lock().unwrap_or_else(|p| p.into_inner()).push((key, avatar));
                notify();
            }
        });
        Self { cache: AvatarCache::new(CACHE_CAPACITY), requests, finished, generation }
    }

    pub fn collect(&mut self) {
        let finished = std::mem::take(&mut *self.finished.lock().unwrap_or_else(|p| p.into_inner()));
        for (key, avatar) in finished {
            self.cache.set(&key, avatar);
        }
    }

    pub fn image(&mut self, key: &str) -> Option<Arc<RgbaImage>> {
        match self.cache.get(key) {
            Some(Avatar::Ready(image)) => Some(image),
            Some(Avatar::Pending | Avatar::Failed) => None,
            None => {
                self.cache.set(key, Avatar::Pending);
                let _ = self.requests.send((self.generation.load(Ordering::SeqCst), key.to_string()));
                None
            }
        }
    }

    pub fn panel_closed(&mut self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        self.cache.forget_unloaded();
    }
}

fn download(agent: &ureq::Agent, config: &Config, access: &Access, key: &str) -> Option<RgbaImage> {
    if !is_avatar_key(key) {
        return None;
    }
    let response = send(agent.get(&config.avatar_url(key)), access).ok()?;
    let mut bytes = Vec::new();
    response.into_reader().take(MAX_AVATAR_BYTES + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > MAX_AVATAR_BYTES {
        return None;
    }
    decode_png(&bytes)
}
