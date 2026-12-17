use std::time::Duration;

#[derive(Debug, Clone)]
pub struct Backoff {
    base: Duration,
    max: Duration,
    failures: u32,
}

impl Backoff {
    pub fn new(base: Duration, max: Duration) -> Self {
        Self { base, max, failures: 0 }
    }

    pub fn failures(&self) -> u32 {
        self.failures
    }

    pub fn reset(&mut self) {
        self.failures = 0;
    }

    /// Equal jitter: half the capped exponential delay is fixed, the other half is random,
    /// so many overlays dropped by the same server restart do not reconnect in lockstep.
    pub fn next_delay(&mut self, jitter: f64) -> Duration {
        let exponent = self.failures.min(16);
        self.failures = self.failures.saturating_add(1);
        let capped = self.base.saturating_mul(1 << exponent).min(self.max);
        let jitter = jitter.clamp(0.0, 1.0);
        capped / 2 + capped.mul_f64(jitter / 2.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn backoff() -> Backoff {
        Backoff::new(Duration::from_secs(2), Duration::from_secs(60))
    }

    #[test]
    fn doubles_until_the_cap() {
        let mut b = backoff();
        let full: Vec<u64> = (0..8).map(|_| b.next_delay(1.0).as_secs()).collect();
        assert_eq!(full, vec![2, 4, 8, 16, 32, 60, 60, 60]);
    }

    #[test]
    fn jitter_stays_between_half_and_full_delay() {
        let mut low = backoff();
        let mut high = backoff();
        for _ in 0..10 {
            let (l, h) = (low.next_delay(0.0), high.next_delay(1.0));
            assert_eq!(l * 2, h);
        }
        assert_eq!(backoff().next_delay(7.0), Duration::from_secs(2));
    }

    #[test]
    fn reset_starts_over_and_many_failures_never_overflow() {
        let mut b = backoff();
        for _ in 0..1000 {
            b.next_delay(0.5);
        }
        assert!(b.next_delay(1.0) <= Duration::from_secs(60));
        b.reset();
        assert_eq!(b.failures(), 0);
        assert_eq!(b.next_delay(1.0), Duration::from_secs(2));
    }
}
