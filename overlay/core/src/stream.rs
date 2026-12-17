use crate::backoff::Backoff;
use crate::sse::SseParser;
use crate::status::Offline;
use std::io::BufRead;
use std::time::Duration;

const PRESENCE_EVENT: &str = "presence";

pub trait Transport {
    type Body: BufRead;
    fn open(&mut self) -> Result<Self::Body, Offline>;
}

pub trait StreamSink {
    fn presence(&mut self, data: &str) -> Result<(), Offline>;
    fn failed(&mut self, reason: Offline);
    fn should_stop(&self) -> bool;
    fn wait(&mut self, delay: Duration) -> bool;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SessionEnd {
    Closed { received: bool },
    Failed { reason: Offline, received: bool },
    Stopped,
}

fn read_session(body: impl BufRead, sink: &mut impl StreamSink) -> SessionEnd {
    let mut parser = SseParser::default();
    let mut received = false;
    for line in body.lines() {
        if sink.should_stop() {
            return SessionEnd::Stopped;
        }
        let Ok(line) = line else {
            return SessionEnd::Failed { reason: Offline::Network, received };
        };
        let Some(event) = parser.push_line(&line) else { continue };
        if event.name != PRESENCE_EVENT {
            continue;
        }
        if let Err(reason) = sink.presence(&event.data) {
            return SessionEnd::Failed { reason, received };
        }
        received = true;
    }
    SessionEnd::Closed { received }
}

pub fn run(
    transport: &mut impl Transport,
    sink: &mut impl StreamSink,
    backoff: &mut Backoff,
    mut jitter: impl FnMut() -> f64,
) {
    while !sink.should_stop() {
        let end = match transport.open() {
            Ok(body) => read_session(body, sink),
            Err(reason) => SessionEnd::Failed { reason, received: false },
        };
        match end {
            SessionEnd::Stopped => return,
            SessionEnd::Closed { received: true } => backoff.reset(),
            SessionEnd::Closed { received: false } => sink.failed(Offline::ServerError),
            SessionEnd::Failed { reason, received } => {
                if received {
                    backoff.reset();
                }
                sink.failed(reason);
            }
        }
        if sink.should_stop() || !sink.wait(backoff.next_delay(jitter())) {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    use std::io::Cursor;

    struct FakeTransport(VecDeque<Result<&'static str, Offline>>);

    impl Transport for FakeTransport {
        type Body = Cursor<&'static str>;
        fn open(&mut self) -> Result<Self::Body, Offline> {
            self.0.pop_front().unwrap_or(Err(Offline::Network)).map(Cursor::new)
        }
    }

    #[derive(Default)]
    struct Recorder {
        log: Vec<String>,
        waits: Vec<Duration>,
        max_waits: usize,
        stop_after_events: Option<usize>,
        events: usize,
    }

    impl StreamSink for Recorder {
        fn presence(&mut self, data: &str) -> Result<(), Offline> {
            if data.starts_with('{') {
                self.events += 1;
                self.log.push(format!("data {data}"));
                Ok(())
            } else {
                Err(Offline::BadPayload)
            }
        }
        fn failed(&mut self, reason: Offline) {
            self.log.push(format!("failed {reason:?}"));
        }
        fn should_stop(&self) -> bool {
            self.stop_after_events.is_some_and(|n| self.events >= n)
        }
        fn wait(&mut self, delay: Duration) -> bool {
            self.waits.push(delay);
            self.waits.len() < self.max_waits
        }
    }

    fn backoff() -> Backoff {
        Backoff::new(Duration::from_secs(2), Duration::from_secs(60))
    }

    #[test]
    fn delivers_presence_events_and_skips_pings() {
        let mut transport = FakeTransport(VecDeque::from([Ok(
            "retry: 5000\n\nevent: presence\ndata: {\"total\":1}\n\n: ping\n\nevent: other\ndata: {}\n\nevent: presence\ndata: {\"total\":2}\n\n",
        )]));
        let mut sink = Recorder { max_waits: 1, ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 1.0);
        assert_eq!(sink.log, vec!["data {\"total\":1}", "data {\"total\":2}"]);
    }

    #[test]
    fn a_live_stream_that_rotates_reconnects_quickly_without_reporting() {
        let mut transport = FakeTransport(VecDeque::from([
            Ok("event: presence\ndata: {\"total\":1}\n\n"),
            Ok("event: presence\ndata: {\"total\":1}\n\n"),
        ]));
        let mut sink = Recorder { max_waits: 2, ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 1.0);
        assert!(sink.log.iter().all(|line| line.starts_with("data")));
        assert_eq!(sink.waits, vec![Duration::from_secs(2), Duration::from_secs(2)]);
    }

    #[test]
    fn an_error_after_valid_data_is_reported_then_retried_quickly() {
        let mut transport = FakeTransport(VecDeque::from([
            Ok("event: presence\ndata: {\"total\":1}\n\nevent: presence\ndata: <html>\n\n"),
            Ok("event: presence\ndata: {\"total\":1}\n\nevent: presence\ndata: <html>\n\n"),
        ]));
        let mut sink = Recorder { max_waits: 2, ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 1.0);
        assert_eq!(
            sink.log,
            vec!["data {\"total\":1}", "failed BadPayload", "data {\"total\":1}", "failed BadPayload"]
        );
        assert_eq!(sink.waits, vec![Duration::from_secs(2), Duration::from_secs(2)]);
    }

    #[test]
    fn failures_are_reported_with_growing_delays() {
        let mut transport = FakeTransport(VecDeque::from([Err(Offline::Rejected), Err(Offline::Network), Ok("")]));
        let mut sink = Recorder { max_waits: 3, ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 1.0);
        assert_eq!(sink.log, vec!["failed Rejected", "failed Network", "failed ServerError"]);
        assert_eq!(sink.waits, vec![Duration::from_secs(2), Duration::from_secs(4), Duration::from_secs(8)]);
    }

    #[test]
    fn a_bad_payload_is_reported_and_retried() {
        let mut transport = FakeTransport(VecDeque::from([Ok("event: presence\ndata: <html>\n\n")]));
        let mut sink = Recorder { max_waits: 1, ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 0.0);
        assert_eq!(sink.log, vec!["failed BadPayload"]);
        assert_eq!(sink.waits, vec![Duration::from_secs(1)]);
    }

    #[test]
    fn stops_between_lines_when_asked() {
        let mut transport = FakeTransport(VecDeque::from([Ok(
            "event: presence\ndata: {\"total\":1}\n\nevent: presence\ndata: {\"total\":2}\n\n",
        )]));
        let mut sink = Recorder { max_waits: 9, stop_after_events: Some(1), ..Default::default() };
        run(&mut transport, &mut sink, &mut backoff(), || 1.0);
        assert_eq!(sink.log, vec!["data {\"total\":1}"]);
        assert!(sink.waits.is_empty());
    }
}
