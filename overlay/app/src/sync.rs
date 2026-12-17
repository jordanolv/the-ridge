use ridge_overlay_core::access::Access;
use ridge_overlay_core::backoff::Backoff;
use ridge_overlay_core::cards::Cards;
use ridge_overlay_core::config::{Config, StreamView};
use ridge_overlay_core::details::DetailsSlot;
use ridge_overlay_core::presence::{VoiceCount, VoicePresence};
use ridge_overlay_core::status::{CardsFetch, CardsState, Details, Link, NextFetch, Offline, Snapshot};
use ridge_overlay_core::stream::{self, StreamSink, Transport};
use std::io::{BufReader, Read};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

const STREAM_READ_TIMEOUT: Duration = Duration::from_secs(60);
const RETRY_BASE: Duration = Duration::from_secs(2);
const RETRY_MAX: Duration = Duration::from_secs(60);
const CARDS_READ_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_CARDS_BYTES: u64 = 256 * 1024;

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
    details: DetailsSlot,
    last_full: Mutex<Option<VoicePresence>>,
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

pub enum Failure {
    SignedOut,
    Status(u16),
    Network,
}

impl Failure {
    pub fn offline(self) -> Offline {
        match self {
            Self::SignedOut => Offline::Rejected,
            Self::Status(code) => Offline::from_status(code),
            Self::Network => Offline::Network,
        }
    }
}

pub fn send(request: ureq::Request, access: &Access) -> Result<ureq::Response, Failure> {
    let bearer = access.bearer().ok_or(Failure::SignedOut)?;
    request.set("Authorization", &bearer.header()).call().map_err(|error| match error {
        ureq::Error::Status(code, _) => {
            if code == 401 {
                access.refused(&bearer);
            }
            Failure::Status(code)
        }
        ureq::Error::Transport(_) => Failure::Network,
    })
}

struct HttpTransport {
    agent: ureq::Agent,
    url: String,
    access: Arc<Access>,
}

impl Transport for HttpTransport {
    type Body = BufReader<Box<dyn Read + Send + Sync + 'static>>;

    fn open(&mut self) -> Result<Self::Body, Offline> {
        send(self.agent.get(&self.url).set("Accept", "text/event-stream"), &self.access)
            .map(|response| BufReader::new(response.into_reader()))
            .map_err(Failure::offline)
    }
}

struct CountSink {
    shared: Arc<Shared>,
    access: Arc<Access>,
}

impl StreamSink for CountSink {
    fn presence(&mut self, data: &str) -> Result<(), Offline> {
        let count = VoiceCount::parse(data).map_err(|_| Offline::BadPayload)?;
        self.shared.update(|s| {
            s.link = Link::Live;
            s.total = Some(count.total);
        });
        Ok(())
    }

    fn failed(&mut self, reason: Offline) {
        if self.access.available() {
            self.shared.update(|s| s.link = Link::Offline(reason));
        }
    }

    fn should_stop(&self) -> bool {
        !self.access.available()
    }

    fn wait(&mut self, delay: Duration) -> bool {
        self.shared.wait(delay);
        true
    }
}

struct DetailsSink(Arc<Shared>, Arc<Access>);

impl DetailsSink {
    fn remember(&self, presence: Option<VoicePresence>) {
        *self.0.last_full.lock().unwrap_or_else(|p| p.into_inner()) = presence;
    }
}

impl StreamSink for DetailsSink {
    fn presence(&mut self, data: &str) -> Result<(), Offline> {
        let presence = VoicePresence::parse(data).map_err(|_| Offline::BadPayload)?;
        self.remember(Some(presence.clone()));
        if self.0.details.wanted() {
            self.0.update(|s| {
                s.link = Link::Live;
                s.total = Some(presence.total);
                s.details = Details::Ready(presence);
            });
        }
        Ok(())
    }

    fn failed(&mut self, reason: Offline) {
        self.remember(None);
        if self.0.details.wanted() {
            self.0.update(|s| s.details = Details::Failed(reason));
        }
    }

    fn should_stop(&self) -> bool {
        !self.0.details.wanted() || !self.1.available()
    }

    fn wait(&mut self, delay: Duration) -> bool {
        self.0.wait(delay);
        !self.should_stop()
    }
}

fn read_details(mut transport: HttpTransport, shared: Arc<Shared>) {
    loop {
        let mut sink = DetailsSink(shared.clone(), transport.access.clone());
        stream::run(&mut transport, &mut sink, &mut Backoff::new(RETRY_BASE, RETRY_MAX), fastrand::f64);
        sink.remember(None);
        if !transport.access.available() {
            shared.details.release();
            return;
        }
        if !shared.details.reader_stopped() {
            return;
        }
    }
}

struct PanelSession {
    shared: Arc<Shared>,
    access: Arc<Access>,
    generation: u64,
}

impl PanelSession {
    fn current(&self) -> bool {
        self.shared.details_generation.load(Ordering::SeqCst) == self.generation && self.access.available()
    }

    fn wait(&self, delay: Duration) -> bool {
        self.shared.wait(delay);
        self.current()
    }
}

struct CardsSource {
    agent: ureq::Agent,
    url: String,
    access: Arc<Access>,
}

impl CardsSource {
    fn fetch(&self) -> CardsFetch {
        let response = match send(self.agent.get(&self.url), &self.access) {
            Ok(response) => response,
            Err(Failure::Status(404)) => return CardsFetch::NotProvided,
            Err(failure) => return CardsFetch::Failed(failure.offline()),
        };
        let mut body = String::new();
        if response.into_reader().take(MAX_CARDS_BYTES + 1).read_to_string(&mut body).is_err() {
            return CardsFetch::Failed(Offline::Network);
        }
        if body.len() as u64 > MAX_CARDS_BYTES {
            return CardsFetch::Failed(Offline::BadPayload);
        }
        Cards::parse(&body).map_or(CardsFetch::Failed(Offline::BadPayload), |cards| CardsFetch::Loaded(Box::new(cards)))
    }
}

fn refresh_cards(source: CardsSource, panel: PanelSession) {
    let mut backoff = Backoff::new(RETRY_BASE, RETRY_MAX);
    while panel.current() {
        let fetched = source.fetch();
        if !panel.current() {
            return;
        }
        let mut next = NextFetch::Stop;
        panel.shared.update(|s| next = s.cards.apply(fetched));
        let delay = match next {
            NextFetch::In(delay) => {
                backoff.reset();
                delay
            }
            NextFetch::Backoff => backoff.next_delay(fastrand::f64()),
            NextFetch::Stop => return,
        };
        if !panel.wait(delay) {
            return;
        }
    }
}

pub struct VoiceSync {
    shared: Arc<Shared>,
    config: Option<Config>,
    access: Arc<Access>,
}

impl VoiceSync {
    pub fn start(config: Result<Config, String>, access: Arc<Access>, notify: Notify) -> Self {
        let link = match &config {
            Ok(_) if access.available() => Link::Connecting,
            Ok(_) => Link::SignedOut,
            Err(problem) => Link::NotConfigured(problem.clone()),
        };
        let shared = Arc::new(Shared {
            snapshot: Mutex::new(Snapshot { link, ..Snapshot::default() }),
            details: DetailsSlot::default(),
            last_full: Mutex::new(None),
            details_generation: AtomicU64::new(0),
            nudged: Mutex::new(0),
            nudge: Condvar::new(),
            notify,
        });
        let config = config.ok();
        if let Some(config) = &config {
            let transport = transport(config, StreamView::Count, &access);
            let sink = CountSink { shared: shared.clone(), access: access.clone() };
            spawn("ridge-voice-count", move || count_while_running(transport, sink));
        }
        Self { shared, config, access }
    }

    pub fn snapshot(&self) -> Snapshot {
        self.shared.lock().clone()
    }

    pub fn show_details(&self) {
        let Some(config) = &self.config else { return };
        if !self.access.available() {
            return;
        }
        let generation = self.shared.details_generation.fetch_add(1, Ordering::SeqCst) + 1;
        let start_reader = self.shared.details.open();
        let kept =
            if start_reader { None } else { self.shared.last_full.lock().unwrap_or_else(|p| p.into_inner()).clone() };
        self.shared.update(|s| {
            s.details = kept.map_or(Details::Loading, Details::Ready);
            s.cards = CardsState::Loading;
        });
        if start_reader {
            let (transport, shared) = (transport(config, StreamView::Full, &self.access), self.shared.clone());
            spawn("ridge-voice-details", move || read_details(transport, shared));
        } else {
            self.reconnect_now();
        }
        let cards =
            CardsSource { agent: http_agent(CARDS_READ_TIMEOUT), url: config.cards_url(), access: self.access.clone() };
        let panel = PanelSession { shared: self.shared.clone(), access: self.access.clone(), generation };
        spawn("ridge-cards", move || refresh_cards(cards, panel));
    }

    pub fn hide_details(&self) {
        self.shared.details.close();
        self.shared.details_generation.fetch_add(1, Ordering::SeqCst);
        self.shared.update(|s| {
            s.details = Details::Idle;
            s.cards = CardsState::Idle;
        });
        self.reconnect_now();
    }

    pub fn reconnect_now(&self) {
        *self.shared.nudged.lock().unwrap_or_else(|p| p.into_inner()) += 1;
        self.shared.nudge.notify_all();
    }
}

fn transport(config: &Config, view: StreamView, access: &Arc<Access>) -> HttpTransport {
    HttpTransport { agent: http_agent(STREAM_READ_TIMEOUT), url: config.voice_stream_url(view), access: access.clone() }
}

fn count_while_running(mut transport: HttpTransport, mut sink: CountSink) {
    loop {
        if !sink.access.available() {
            sink.shared.update(|s| {
                s.link = Link::SignedOut;
                s.total = None;
            });
            sink.access.wait_until_available();
            sink.shared.update(|s| s.link = Link::Connecting);
        }
        stream::run(&mut transport, &mut sink, &mut Backoff::new(RETRY_BASE, RETRY_MAX), fastrand::f64);
    }
}

fn spawn(name: &str, work: impl FnOnce() + Send + 'static) {
    let _ = std::thread::Builder::new().name(name.into()).spawn(work);
}
