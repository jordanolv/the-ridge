use ridge_overlay_core::backoff::Backoff;
use ridge_overlay_core::config::{Config, StreamView};
use ridge_overlay_core::presence::{VoiceCount, VoicePresence};
use ridge_overlay_core::status::{Details, Link, Offline, Snapshot};
use ridge_overlay_core::stream::{self, StreamSink, Transport};
use std::io::{BufReader, Read};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

const STREAM_READ_TIMEOUT: Duration = Duration::from_secs(60);
const RETRY_BASE: Duration = Duration::from_secs(2);
const RETRY_MAX: Duration = Duration::from_secs(60);

pub type Notify = Arc<dyn Fn() + Send + Sync>;

pub fn http_agent(read_timeout: Duration) -> ureq::Agent {
    let builder = ureq::AgentBuilder::new()
        .user_agent(concat!("the-ridge-overlay/", env!("CARGO_PKG_VERSION")))
        .timeout_connect(Duration::from_secs(10))
        .timeout_write(Duration::from_secs(10))
        .timeout_read(read_timeout)
        .redirects(0);
    match native_tls::TlsConnector::new() {
        Ok(connector) => builder.tls_connector(Arc::new(connector)),
        Err(_) => builder,
    }
    .build()
}

struct Shared {
    snapshot: Mutex<Snapshot>,
    details_generation: AtomicU64,
    nudged: Mutex<u64>,
    nudge: Condvar,
    notify: Notify,
}

impl Shared {
    fn lock(&self) -> MutexGuard<'_, Snapshot> {
        self.snapshot.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn update(&self, change: impl FnOnce(&mut Snapshot)) {
        let changed = {
            let mut snapshot = self.lock();
            let before = snapshot.clone();
            change(&mut snapshot);
            *snapshot != before
        };
        if changed {
            (self.notify)();
        }
    }

    fn wait(&self, delay: Duration) {
        let guard = self.nudged.lock().unwrap_or_else(|p| p.into_inner());
        let seen = *guard;
        let _ = self.nudge.wait_timeout_while(guard, delay, |count| *count == seen);
    }
}

struct HttpTransport {
    agent: ureq::Agent,
    url: String,
    authorization: String,
}

impl Transport for HttpTransport {
    type Body = BufReader<Box<dyn Read + Send + Sync + 'static>>;

    fn open(&mut self) -> Result<Self::Body, Offline> {
        match self
            .agent
            .get(&self.url)
            .set("Authorization", &self.authorization)
            .set("Accept", "text/event-stream")
            .call()
        {
            Ok(response) => Ok(BufReader::new(response.into_reader())),
            Err(ureq::Error::Status(code, _)) => Err(Offline::from_status(code)),
            Err(ureq::Error::Transport(_)) => Err(Offline::Network),
        }
    }
}

struct CountSink(Arc<Shared>);

impl StreamSink for CountSink {
    fn presence(&mut self, data: &str) -> Result<(), Offline> {
        let count = VoiceCount::parse(data).map_err(|_| Offline::BadPayload)?;
        self.0.update(|s| {
            s.link = Link::Live;
            s.total = Some(count.total);
        });
        Ok(())
    }

    fn failed(&mut self, reason: Offline) {
        self.0.update(|s| s.link = Link::Offline(reason));
    }

    fn should_stop(&self) -> bool {
        false
    }

    fn wait(&mut self, delay: Duration) -> bool {
        self.0.wait(delay);
        true
    }
}

struct DetailsSink {
    shared: Arc<Shared>,
    generation: u64,
}

impl DetailsSink {
    fn current(&self) -> bool {
        self.shared.details_generation.load(Ordering::SeqCst) == self.generation
    }
}

impl StreamSink for DetailsSink {
    fn presence(&mut self, data: &str) -> Result<(), Offline> {
        let presence = VoicePresence::parse(data).map_err(|_| Offline::BadPayload)?;
        if self.current() {
            self.shared.update(|s| {
                s.link = Link::Live;
                s.total = Some(presence.total);
                s.details = Details::Ready(presence);
            });
        }
        Ok(())
    }

    fn failed(&mut self, reason: Offline) {
        if self.current() {
            self.shared.update(|s| s.details = Details::Failed(reason));
        }
    }

    fn should_stop(&self) -> bool {
        !self.current()
    }

    fn wait(&mut self, delay: Duration) -> bool {
        self.shared.wait(delay);
        self.current()
    }
}

pub struct VoiceSync {
    shared: Arc<Shared>,
    config: Option<Config>,
}

impl VoiceSync {
    pub fn start(config: Result<Config, String>, notify: Notify) -> Self {
        let link = match &config {
            Ok(_) => Link::Connecting,
            Err(problem) => Link::NotConfigured(problem.clone()),
        };
        let shared = Arc::new(Shared {
            snapshot: Mutex::new(Snapshot { link, ..Snapshot::default() }),
            details_generation: AtomicU64::new(0),
            nudged: Mutex::new(0),
            nudge: Condvar::new(),
            notify,
        });
        let config = config.ok();
        if let Some(config) = &config {
            let mut transport = transport(config, StreamView::Count);
            let mut sink = CountSink(shared.clone());
            spawn("ridge-voice-count", move || {
                stream::run(&mut transport, &mut sink, &mut Backoff::new(RETRY_BASE, RETRY_MAX), fastrand::f64);
            });
        }
        Self { shared, config }
    }

    pub fn snapshot(&self) -> Snapshot {
        self.shared.lock().clone()
    }

    pub fn show_details(&self) {
        let Some(config) = &self.config else { return };
        let generation = self.shared.details_generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.shared.update(|s| s.details = Details::Loading);
        let mut transport = transport(config, StreamView::Full);
        let mut sink = DetailsSink { shared: self.shared.clone(), generation };
        spawn("ridge-voice-details", move || {
            stream::run(&mut transport, &mut sink, &mut Backoff::new(RETRY_BASE, RETRY_MAX), fastrand::f64);
        });
    }

    pub fn hide_details(&self) {
        self.shared.details_generation.fetch_add(1, Ordering::SeqCst);
        self.shared.update(|s| s.details = Details::Idle);
        self.reconnect_now();
    }

    pub fn reconnect_now(&self) {
        *self.shared.nudged.lock().unwrap_or_else(|p| p.into_inner()) += 1;
        self.shared.nudge.notify_all();
    }
}

fn transport(config: &Config, view: StreamView) -> HttpTransport {
    HttpTransport {
        agent: http_agent(STREAM_READ_TIMEOUT),
        url: config.voice_stream_url(view),
        authorization: format!("Bearer {}", config.token),
    }
}

fn spawn(name: &str, work: impl FnOnce() + Send + 'static) {
    let _ = std::thread::Builder::new().name(name.into()).spawn(work);
}
