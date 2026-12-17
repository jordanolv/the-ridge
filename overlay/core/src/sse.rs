#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseEvent {
    pub name: String,
    pub data: String,
}

#[derive(Debug, Default)]
pub struct SseParser {
    name: Option<String>,
    data: Vec<String>,
    retry_ms: Option<u64>,
}

impl SseParser {
    pub fn push_line(&mut self, line: &str) -> Option<SseEvent> {
        let line = line.strip_suffix('\r').unwrap_or(line);
        if line.is_empty() {
            return self.dispatch();
        }
        if line.starts_with(':') {
            return None;
        }
        let (field, value) = match line.split_once(':') {
            Some((field, value)) => (field, value.strip_prefix(' ').unwrap_or(value)),
            None => (line, ""),
        };
        match field {
            "event" => self.name = Some(value.to_string()),
            "data" => self.data.push(value.to_string()),
            "retry" => self.retry_ms = value.parse().ok().or(self.retry_ms),
            _ => {}
        }
        None
    }

    pub fn retry_ms(&self) -> Option<u64> {
        self.retry_ms
    }

    fn dispatch(&mut self) -> Option<SseEvent> {
        let name = self.name.take();
        if self.data.is_empty() {
            return None;
        }
        let data = std::mem::take(&mut self.data).join("\n");
        Some(SseEvent { name: name.unwrap_or_else(|| "message".into()), data })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed(parser: &mut SseParser, raw: &str) -> Vec<SseEvent> {
        raw.split('\n').filter_map(|line| parser.push_line(line)).collect()
    }

    #[test]
    fn reads_the_bot_stream() {
        let mut parser = SseParser::default();
        let events = feed(
            &mut parser,
            "retry: 5000\n\nevent: presence\ndata: {\"total\":1}\n\n: ping\n\nevent: presence\ndata: {\"total\":2}\n\n",
        );
        assert_eq!(parser.retry_ms(), Some(5000));
        assert_eq!(
            events,
            vec![
                SseEvent { name: "presence".into(), data: "{\"total\":1}".into() },
                SseEvent { name: "presence".into(), data: "{\"total\":2}".into() },
            ]
        );
    }

    #[test]
    fn handles_crlf_multiline_data_and_default_name() {
        let mut parser = SseParser::default();
        let events = feed(&mut parser, "data: a\r\ndata:b\r\n\r\n");
        assert_eq!(events, vec![SseEvent { name: "message".into(), data: "a\nb".into() }]);
    }

    #[test]
    fn an_incomplete_event_is_not_dispatched() {
        let mut parser = SseParser::default();
        assert!(feed(&mut parser, "event: presence\ndata: {\"total\"").is_empty());
    }

    #[test]
    fn an_event_name_without_data_does_not_leak_into_the_next_one() {
        let mut parser = SseParser::default();
        let events = feed(&mut parser, "event: presence\n\ndata: x\n\n");
        assert_eq!(events, vec![SseEvent { name: "message".into(), data: "x".into() }]);
    }
}
