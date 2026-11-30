//! How much the app tightens pauses: a user setting, not Claude's call. Claude only sees the long silences
//! inside a sentence, as a hint that something went wrong there.

use serde::{Deserialize, Serialize};

/// The user's "Tighten pauses" choice.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Tighten {
    Off,
    #[default]
    Natural,
    Tight,
}

/// Every pause of `min_s` or more is shortened down to `keep_s`.
#[derive(Serialize, Deserialize, Debug, PartialEq, Clone, Copy)]
pub struct ShortenPauses {
    pub min_s: f64,
    pub keep_s: f64,
}

impl Tighten {
    pub fn rule(self) -> Option<ShortenPauses> {
        match self {
            Tighten::Off => None,
            Tighten::Natural => Some(ShortenPauses { min_s: 1.0, keep_s: 0.4 }),
            Tighten::Tight => Some(ShortenPauses { min_s: 0.6, keep_s: 0.25 }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn natural_is_the_default_and_tight_cuts_shorter_pauses() {
        assert_eq!(Tighten::default(), Tighten::Natural);
        assert_eq!(Tighten::Off.rule(), None);
        let (natural, tight) = (Tighten::Natural.rule().unwrap(), Tighten::Tight.rule().unwrap());
        assert!(tight.min_s < natural.min_s && tight.keep_s < natural.keep_s);
        assert_eq!(serde_json::from_str::<Tighten>("\"tight\"").unwrap(), Tighten::Tight);
    }
}
