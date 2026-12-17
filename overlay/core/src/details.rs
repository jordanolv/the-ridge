use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Default)]
pub struct DetailsSlot {
    wanted: AtomicBool,
    running: AtomicBool,
}

impl DetailsSlot {
    pub fn open(&self) -> bool {
        self.wanted.store(true, Ordering::SeqCst);
        !self.running.swap(true, Ordering::SeqCst)
    }

    pub fn close(&self) {
        self.wanted.store(false, Ordering::SeqCst);
    }

    pub fn wanted(&self) -> bool {
        self.wanted.load(Ordering::SeqCst)
    }

    pub fn release(&self) {
        self.running.store(false, Ordering::SeqCst);
    }

    pub fn reader_stopped(&self) -> bool {
        self.running.store(false, Ordering::SeqCst);
        self.wanted() && !self.running.swap(true, Ordering::SeqCst)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopening_before_the_reader_stops_reuses_its_connection() {
        let slot = DetailsSlot::default();
        assert!(slot.open(), "première ouverture : un lecteur démarre");
        slot.close();
        assert!(!slot.open(), "réouverture pendant que le lecteur attend : pas de second flux");
        slot.close();
        assert!(!slot.open());
        assert!(slot.wanted());
    }

    #[test]
    fn a_stopped_reader_hands_over_cleanly() {
        let slot = DetailsSlot::default();
        assert!(slot.open());
        slot.close();
        assert!(!slot.reader_stopped(), "replié : le lecteur s'arrête pour de bon");
        assert!(slot.open(), "la prochaine ouverture relance un lecteur");

        assert!(slot.reader_stopped(), "rouvert entre-temps : le même lecteur repart");
        slot.close();
        assert!(!slot.reader_stopped());
        assert!(!slot.wanted());
    }

    #[test]
    fn a_reader_stopped_by_a_sign_out_lets_the_next_opening_start_one() {
        let slot = DetailsSlot::default();
        assert!(slot.open());
        slot.release();
        assert!(slot.wanted(), "le panneau est toujours ouvert");
        assert!(slot.open(), "reconnecté : un nouveau lecteur démarre");
    }
}
