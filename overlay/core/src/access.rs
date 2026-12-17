use std::sync::{Condvar, Mutex, MutexGuard, OnceLock};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bearer {
    token: String,
    member: bool,
}

impl Bearer {
    pub fn header(&self) -> String {
        format!("Bearer {}", self.token)
    }
}

type Listener = Box<dyn Fn() + Send + Sync>;

/// Jeton des routes publiques : le jeton partagé d'overlay.toml s'il y en a un (overlays
/// installés avant la connexion Discord), sinon la session du membre connecté.
pub struct Access {
    shared: Option<String>,
    member: Mutex<Option<String>>,
    changed: Condvar,
    member_refused: OnceLock<Listener>,
}

impl Access {
    pub fn new(shared: Option<String>, member: Option<String>) -> Self {
        Self { shared, member: Mutex::new(member), changed: Condvar::new(), member_refused: OnceLock::new() }
    }

    fn member(&self) -> MutexGuard<'_, Option<String>> {
        self.member.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn bearer(&self) -> Option<Bearer> {
        if let Some(token) = &self.shared {
            return Some(Bearer { token: token.clone(), member: false });
        }
        self.member().clone().map(|token| Bearer { token, member: true })
    }

    pub fn available(&self) -> bool {
        self.shared.is_some() || self.member().is_some()
    }

    pub fn member_token(&self) -> Option<String> {
        self.member().clone()
    }

    pub fn signed_in(&self, token: String) {
        *self.member() = Some(token);
        self.changed.notify_all();
    }

    pub fn signed_out(&self) -> Option<String> {
        let token = self.member().take();
        self.changed.notify_all();
        token
    }

    pub fn on_member_refused(&self, listener: impl Fn() + Send + Sync + 'static) {
        let _ = self.member_refused.set(Box::new(listener));
    }

    /// Le bot a refusé ce jeton membre : session révoquée, expirée ou membre parti du serveur.
    /// Sans effet si le membre s'est reconnecté entre-temps avec un autre jeton.
    pub fn refused(&self, bearer: &Bearer) -> bool {
        bearer.member && self.refuse_member(&bearer.token)
    }

    pub fn refuse_member(&self, token: &str) -> bool {
        let ended = {
            let mut member = self.member();
            let current = member.as_deref() == Some(token);
            if current {
                *member = None;
            }
            current
        };
        if ended {
            self.changed.notify_all();
            if let Some(listener) = self.member_refused.get() {
                listener();
            }
        }
        ended
    }

    pub fn wait_until_available(&self) {
        if self.shared.is_some() {
            return;
        }
        let member = self.member();
        drop(self.changed.wait_while(member, |token| token.is_none()).unwrap_or_else(|p| p.into_inner()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::time::Duration;

    #[test]
    fn the_shared_token_wins_and_never_ends_the_member_session() {
        let access = Access::new(Some("partage".into()), Some("membre".into()));
        let bearer = access.bearer().unwrap();
        assert_eq!(bearer.header(), "Bearer partage");
        assert!(!access.refused(&bearer));
        assert_eq!(access.member_token().as_deref(), Some("membre"));
    }

    #[test]
    fn without_a_shared_token_the_member_session_is_used_for_everything() {
        let access = Access::new(None, None);
        assert!(!access.available());
        assert_eq!(access.bearer(), None);
        access.signed_in("membre".into());
        assert_eq!(access.bearer().unwrap().header(), "Bearer membre");
        assert_eq!(access.signed_out().as_deref(), Some("membre"));
        assert!(!access.available());
    }

    #[test]
    fn a_refused_member_token_signs_out_once_and_spares_a_newer_session() {
        let access = Access::new(None, Some("ancien".into()));
        let calls = Arc::new(AtomicUsize::new(0));
        let counted = calls.clone();
        access.on_member_refused(move || {
            counted.fetch_add(1, Ordering::SeqCst);
        });
        let old = access.bearer().unwrap();
        access.signed_in("nouveau".into());
        assert!(!access.refused(&old), "reconnecté entre-temps : la nouvelle session reste");
        let current = access.bearer().unwrap();
        assert!(access.refused(&current));
        assert!(!access.refused(&current));
        assert_eq!(calls.load(Ordering::SeqCst), 1);
        assert!(!access.available());
    }

    #[test]
    fn waiting_blocks_until_a_member_signs_in() {
        let access = Arc::new(Access::new(None, None));
        let waiter = {
            let access = access.clone();
            std::thread::spawn(move || access.wait_until_available())
        };
        std::thread::sleep(Duration::from_millis(30));
        assert!(!waiter.is_finished());
        access.signed_in("membre".into());
        waiter.join().unwrap();
    }
}
