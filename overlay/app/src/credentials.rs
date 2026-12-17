use crate::system::wide;
use std::ptr::null_mut;
use windows_sys::Win32::Security::Credentials::{
    CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
};

const MAX_BLOB: usize = 2560;

pub struct StoredSession {
    pub token: String,
    pub name: String,
}

fn from_wide(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let len = (0..).take_while(|&i| unsafe { *ptr.add(i) } != 0).count();
    String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(ptr, len) })
}

/// Coffre Windows (Gestionnaire d'identification) : le jeton y est chiffré par DPAPI pour la session
/// Windows de l'utilisateur, jamais écrit dans overlay.toml. Une cible par serveur (prod, staging).
pub struct CredentialStore {
    target: Vec<u16>,
}

impl CredentialStore {
    pub fn for_host(host: &str) -> Self {
        Self { target: wide(&format!("TheRidgeOverlay/membre/{host}")) }
    }

    pub fn load(&self) -> Option<StoredSession> {
        let mut credential: *mut CREDENTIALW = null_mut();
        if unsafe { CredReadW(self.target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut credential) } == 0 {
            return None;
        }
        let stored = unsafe {
            let c = &*credential;
            let blob = std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize);
            let token = String::from_utf8(blob.to_vec()).ok();
            token.map(|token| StoredSession { token, name: from_wide(c.UserName) })
        };
        unsafe { CredFree(credential.cast()) };
        stored.filter(|s| !s.token.is_empty())
    }

    pub fn save(&self, session: &StoredSession) -> bool {
        let mut blob = session.token.as_bytes().to_vec();
        if blob.len() > MAX_BLOB {
            return false;
        }
        let mut target = self.target.clone();
        let mut user = wide(&session.name);
        let credential = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            CredentialBlobSize: blob.len() as u32,
            CredentialBlob: blob.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            UserName: user.as_mut_ptr(),
            ..CREDENTIALW::default()
        };
        let saved = unsafe { CredWriteW(&credential, 0) } != 0;
        blob.iter_mut().for_each(|b| *b = 0);
        saved
    }

    pub fn delete(&self) {
        unsafe { CredDeleteW(self.target.as_ptr(), CRED_TYPE_GENERIC, 0) };
    }
}
