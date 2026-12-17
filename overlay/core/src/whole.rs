//! Compteurs envoyés par le bot. Ce sont des nombres JavaScript : une XP vocale à 1,5 par minute
//! arrive en `1234.5`, une valeur absente en `null`. Un entier strict ferait échouer toute la
//! réponse pour un seul champ ; on garde la partie entière, bornée à zéro.

use serde::{Deserialize, Deserializer};
use serde_json::Number;

fn floor(number: Option<Number>) -> u64 {
    let Some(number) = number else { return 0 };
    number.as_u64().unwrap_or_else(|| number.as_f64().filter(|f| f.is_finite() && *f > 0.0).map_or(0, |f| f as u64))
}

pub fn u64<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    Option::<Number>::deserialize(deserializer).map(floor)
}

pub fn u32<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    u64(deserializer).map(|value| u32::try_from(value).unwrap_or(u32::MAX))
}

pub fn optional_u32<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u32>, D::Error> {
    Option::<Number>::deserialize(deserializer)
        .map(|number| number.map(|n| u32::try_from(floor(Some(n))).unwrap_or(u32::MAX)))
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    #[derive(Deserialize)]
    struct Counts {
        #[serde(default, deserialize_with = "super::u64")]
        big: u64,
        #[serde(default, deserialize_with = "super::u32")]
        small: u32,
        #[serde(default, deserialize_with = "super::optional_u32")]
        maybe: Option<u32>,
    }

    fn read(json: &str) -> (u64, u32, Option<u32>) {
        let counts: Counts = serde_json::from_str(json).unwrap();
        (counts.big, counts.small, counts.maybe)
    }

    #[test]
    fn floats_negatives_nulls_and_gaps_become_whole_numbers() {
        assert_eq!(read(r#"{"big": 1234.5, "small": 7, "maybe": 2.9}"#), (1234, 7, Some(2)));
        assert_eq!(read(r#"{"big": -3, "small": -0.5, "maybe": null}"#), (0, 0, None));
        assert_eq!(read(r#"{"big": null}"#), (0, 0, None));
        assert_eq!(read(r#"{"big": 1e30, "small": 5000000000}"#), (u64::MAX, u32::MAX, None));
    }

    #[test]
    fn a_number_is_still_required_to_be_a_number() {
        assert!(serde_json::from_str::<Counts>(r#"{"big": "12"}"#).is_err());
    }
}
