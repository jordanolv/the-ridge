use crate::credentials::{CredentialStore, StoredSession};
use crate::sync::{http_agent, Notify};
use crate::system::{open_in_browser, random_bytes};
use ridge_overlay_core::access::Access;
use ridge_overlay_core::config::Config;
use ridge_overlay_core::login::{
    base64url, challenge_for, loopback_response, redeem_body, LoginFailure, LoopbackRequest, Redeemed, LOGIN_WINDOW,
    MAX_REQUEST_HEAD, VERIFIER_BYTES,
};
use ridge_overlay_core::member::{Account, MemberSnapshot, Notice, Profile, ProfileFetch, ProfileState};
use ridge_overlay_core::status::Offline;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

const PROFILE_READ_TIMEOUT: Duration = Duration::from_secs(15);
const REQUEST_READ_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_PROFILE_BYTES: u64 = 64 * 1024;
const MAX_REDEEM_BYTES: u64 = 8 * 1024;

struct Shared {
    snapshot: Mutex<MemberSnapshot>,
    access: Arc<Access>,
    login: AtomicU64,
    panel_open: AtomicBool,
    profile_in_flight: Mutex<Option<String>>,
    notify: Notify,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Shared {
    fn update(&self, change: impl FnOnce(&mut MemberSnapshot)) {
        let changed = {
            let mut snapshot = lock(&self.snapshot);
            let before = snapshot.clone();
            change(&mut snapshot);
            *snapshot != before
        };
        if changed {
            (self.notify)();
        }
    }

    fn token(&self) -> Option<String> {
        self.access.member_token()
    }
}

struct LoginAttempt {
    generation: u64,
    port: u16,
    finished: Mutex<bool>,
    done: Condvar,
}

impl LoginAttempt {
    fn finish(&self) {
        *lock(&self.finished) = true;
        self.done.notify_all();
    }

    fn wake_listener(&self) {
        let _ = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, self.port)), Duration::from_secs(1));
    }
}

pub struct MemberSync {
    shared: Arc<Shared>,
    config: Option<Config>,
    store: Option<Arc<CredentialStore>>,
    attempt: Mutex<Option<Arc<LoginAttempt>>>,
}

impl MemberSync {
    pub fn start(config: Option<Config>, notify: Notify) -> Self {
        let store = config.as_ref().map(|config| Arc::new(CredentialStore::for_host(config.host())));
        let saved = store.as_ref().and_then(|store| store.load());
        let account = saved.as_ref().map_or(Account::SignedOut, |s| Account::SignedIn { name: s.name.clone() });
        let shared_token = config.as_ref().and_then(|config| config.token.clone());
        let shared = Arc::new(Shared {
            snapshot: Mutex::new(MemberSnapshot { account, ..MemberSnapshot::default() }),
            access: Arc::new(Access::new(shared_token, saved.map(|s| s.token))),
            login: AtomicU64::new(0),
            panel_open: AtomicBool::new(false),
            profile_in_flight: Mutex::new(None),
            notify,
        });
        let (weak, forget) = (Arc::downgrade(&shared), store.clone());
        shared.access.on_member_refused(move || {
            if let Some(store) = &forget {
                store.delete();
            }
            if let Some(shared) = weak.upgrade() {
                shared.update(|s| s.apply(ProfileFetch::SignedOut));
            }
        });
        Self { shared, config, store, attempt: Mutex::new(None) }
    }

    pub fn access(&self) -> Arc<Access> {
        self.shared.access.clone()
    }

    pub fn snapshot(&self) -> MemberSnapshot {
        lock(&self.shared.snapshot).clone()
    }

    pub fn panel_opened(&self) {
        self.shared.panel_open.store(true, Ordering::SeqCst);
        self.load_profile();
    }

    pub fn panel_closed(&self) {
        self.shared.panel_open.store(false, Ordering::SeqCst);
    }

    fn load_profile(&self) {
        if let Some(config) = &self.config {
            fetch_profile(config.clone(), self.shared.clone());
        }
    }

    pub fn sign_in(&self) {
        let (Some(config), Some(store)) = (&self.config, &self.store) else { return };
        self.cancel_sign_in();
        let failed = |failure: LoginFailure| {
            self.shared.update(|s| {
                s.account = Account::SignedOut;
                s.notice = Some(Notice::Login(failure));
            })
        };
        let Some(verifier) = random_bytes::<VERIFIER_BYTES>().map(|bytes| base64url(&bytes)) else {
            return failed(LoginFailure::Browser);
        };
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)) else { return failed(LoginFailure::Browser) };
        let Ok(port) = listener.local_addr().map(|address| address.port()) else {
            return failed(LoginFailure::Browser);
        };
        if !open_in_browser(&config.login_start_url(port, &challenge_for(&verifier))) {
            return failed(LoginFailure::Browser);
        }

        let generation = self.shared.login.fetch_add(1, Ordering::SeqCst) + 1;
        let attempt = Arc::new(LoginAttempt { generation, port, finished: Mutex::new(false), done: Condvar::new() });
        *lock(&self.attempt) = Some(attempt.clone());
        self.shared.update(|s| {
            s.account = Account::SigningIn;
            s.notice = None;
        });

        let login = Login { config: config.clone(), store: store.clone(), shared: self.shared.clone(), verifier };
        let (watched, watchdog_shared) = (attempt.clone(), self.shared.clone());
        spawn("ridge-login", move || login.run(listener, &attempt));
        spawn("ridge-login-timeout", move || {
            let finished = lock(&watched.finished);
            let (finished, _) = watched
                .done
                .wait_timeout_while(finished, LOGIN_WINDOW, |done| !*done)
                .unwrap_or_else(|p| p.into_inner());
            if *finished {
                return;
            }
            drop(finished);
            if watchdog_shared
                .login
                .compare_exchange(watched.generation, watched.generation + 1, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
            {
                watchdog_shared.update(|s| {
                    s.account = Account::SignedOut;
                    s.notice = Some(Notice::Login(LoginFailure::TimedOut));
                });
            }
            watched.wake_listener();
        });
    }

    pub fn cancel_sign_in(&self) {
        let Some(attempt) = lock(&self.attempt).take() else { return };
        if self
            .shared
            .login
            .compare_exchange(attempt.generation, attempt.generation + 1, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            self.shared.update(|s| {
                if s.account == Account::SigningIn {
                    s.account = Account::SignedOut;
                }
            });
        }
        let was_running = !std::mem::replace(&mut *lock(&attempt.finished), true);
        attempt.done.notify_all();
        if was_running {
            attempt.wake_listener();
        }
    }

    pub fn sign_out(&self) {
        self.cancel_sign_in();
        let token = self.shared.access.signed_out();
        if let Some(store) = &self.store {
            store.delete();
        }
        self.shared.update(|s| *s = MemberSnapshot::default());
        if let (Some(config), Some(token)) = (&self.config, token) {
            let (url, shared) = (config.logout_url(), self.shared.clone());
            spawn("ridge-logout", move || {
                let response =
                    http_agent(PROFILE_READ_TIMEOUT).post(&url).set("Authorization", &format!("Bearer {token}")).call();
                let revoked = matches!(response, Ok(_) | Err(ureq::Error::Status(401, _)));
                if !revoked {
                    shared.update(|s| {
                        if s.account == Account::SignedOut {
                            s.notice = Some(Notice::LogoutUnconfirmed);
                        }
                    });
                }
            });
        }
    }
}

struct Login {
    config: Config,
    store: Arc<CredentialStore>,
    shared: Arc<Shared>,
    verifier: String,
}

impl Login {
    fn current(&self, attempt: &LoginAttempt) -> bool {
        self.shared.login.load(Ordering::SeqCst) == attempt.generation
    }

    fn run(self, listener: TcpListener, attempt: &LoginAttempt) {
        for stream in listener.incoming() {
            if !self.current(attempt) {
                break;
            }
            let Ok(mut stream) = stream else { continue };
            match read_request(&mut stream) {
                LoopbackRequest::Other => {
                    respond(
                        &mut stream,
                        "404 Not Found",
                        "Introuvable",
                        "Cette adresse ne sert qu'à la connexion de l'overlay.",
                    );
                }
                LoopbackRequest::Failed(failure) => {
                    respond(&mut stream, "200 OK", "Connexion annulée", failure.message());
                    self.conclude(attempt, Err(failure));
                    break;
                }
                LoopbackRequest::Ticket(ticket) => {
                    let outcome = self.redeem(&ticket);
                    match &outcome {
                        Ok(redeemed) => respond(
                            &mut stream,
                            "200 OK",
                            "Overlay connecté",
                            &format!(
                                "Connecté en tant que {}. Tu peux fermer cet onglet et revenir en jeu.",
                                html_escape(&redeemed.name)
                            ),
                        ),
                        Err(failure) => respond(&mut stream, "200 OK", "Connexion refusée", failure.message()),
                    }
                    self.conclude(attempt, outcome);
                    break;
                }
            }
        }
        attempt.finish();
    }

    fn redeem(&self, ticket: &str) -> Result<Redeemed, LoginFailure> {
        let response = http_agent(PROFILE_READ_TIMEOUT)
            .post(&self.config.redeem_url())
            .set("Content-Type", "application/json")
            .send_string(&redeem_body(ticket, &self.verifier))
            .map_err(|_| LoginFailure::Redeem)?;
        let mut body = String::new();
        response.into_reader().take(MAX_REDEEM_BYTES).read_to_string(&mut body).map_err(|_| LoginFailure::Redeem)?;
        Redeemed::parse(&body).ok_or(LoginFailure::Redeem)
    }

    fn conclude(&self, attempt: &LoginAttempt, outcome: Result<Redeemed, LoginFailure>) {
        if self
            .shared
            .login
            .compare_exchange(attempt.generation, attempt.generation + 1, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        match outcome {
            Ok(redeemed) => {
                let saved =
                    self.store.save(&StoredSession { token: redeemed.token.clone(), name: redeemed.name.clone() });
                self.shared.access.signed_in(redeemed.token);
                self.shared.update(|s| {
                    s.account = Account::SignedIn { name: redeemed.name };
                    s.profile = ProfileState::Idle;
                    s.notice = (!saved).then_some(Notice::StorageFailed);
                });
                if self.shared.panel_open.load(Ordering::SeqCst) {
                    fetch_profile(self.config.clone(), self.shared.clone());
                }
            }
            Err(failure) => self.shared.update(|s| {
                s.account = Account::SignedOut;
                s.notice = Some(Notice::Login(failure));
            }),
        }
    }
}

fn read_request(stream: &mut TcpStream) -> LoopbackRequest {
    let _ = stream.set_read_timeout(Some(REQUEST_READ_TIMEOUT));
    let mut head = Vec::new();
    let mut chunk = [0u8; 1024];
    while head.len() < MAX_REQUEST_HEAD && !head.windows(4).any(|w| w == b"\r\n\r\n") {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(read) => head.extend_from_slice(&chunk[..read]),
        }
    }
    LoopbackRequest::parse(&String::from_utf8_lossy(&head))
}

fn respond(stream: &mut TcpStream, status: &str, title: &str, message: &str) {
    let _ = stream.write_all(loopback_response(status, title, message).as_bytes());
    let _ = stream.flush();
}

fn html_escape(text: &str) -> String {
    text.chars()
        .map(|c| match c {
            '<' => "&lt;".into(),
            '>' => "&gt;".into(),
            '&' => "&amp;".into(),
            '"' => "&quot;".into(),
            other => other.to_string(),
        })
        .collect()
}

fn fetch_profile(config: Config, shared: Arc<Shared>) {
    let Some(token) = shared.token() else { return };
    {
        let mut in_flight = lock(&shared.profile_in_flight);
        if in_flight.as_deref() == Some(token.as_str()) {
            return;
        }
        *in_flight = Some(token.clone());
    }
    shared.update(|s| {
        if !matches!(s.profile, ProfileState::Ready(_)) {
            s.profile = ProfileState::Loading;
        }
    });
    spawn("ridge-profile", move || {
        let fetched = profile_request(&config, &token);
        {
            let mut in_flight = lock(&shared.profile_in_flight);
            if in_flight.as_deref() == Some(token.as_str()) {
                *in_flight = None;
            }
        }
        if shared.token().as_deref() != Some(token.as_str()) {
            return;
        }
        if matches!(fetched, ProfileFetch::SignedOut) {
            shared.access.refuse_member(&token);
            return;
        }
        shared.update(|s| s.apply(fetched));
    });
}

fn profile_request(config: &Config, token: &str) -> ProfileFetch {
    let response = match http_agent(PROFILE_READ_TIMEOUT)
        .get(&config.profile_url())
        .set("Authorization", &format!("Bearer {token}"))
        .call()
    {
        Ok(response) => response,
        Err(ureq::Error::Status(401, _)) => return ProfileFetch::SignedOut,
        Err(ureq::Error::Status(404, _)) => return ProfileFetch::NotProvided,
        Err(ureq::Error::Status(code, _)) => return ProfileFetch::Failed(Offline::from_status(code)),
        Err(ureq::Error::Transport(_)) => return ProfileFetch::Failed(Offline::Network),
    };
    let mut body = String::new();
    if response.into_reader().take(MAX_PROFILE_BYTES + 1).read_to_string(&mut body).is_err() {
        return ProfileFetch::Failed(Offline::Network);
    }
    if body.len() as u64 > MAX_PROFILE_BYTES {
        return ProfileFetch::Failed(Offline::BadPayload);
    }
    Profile::parse(&body).map_or(ProfileFetch::Failed(Offline::BadPayload), |p| ProfileFetch::Loaded(Box::new(p)))
}

fn spawn(name: &str, work: impl FnOnce() + Send + 'static) {
    let _ = std::thread::Builder::new().name(name.into()).spawn(work);
}
