//! Exact-model fallback data for WB coordinates, separate from base development.
//! Dataset provenance and LGPL-2.1 notice: vendor/camera-white-balance/UPSTREAM.md.
use crate::WhiteBalanceCalibration;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Deserialize)]
struct Profile {
    make: String,
    models: Vec<String>,
    calibrations: Vec<WhiteBalanceCalibration>,
}

pub(crate) fn lookup(make: Option<&str>, model: Option<&str>) -> Vec<WhiteBalanceCalibration> {
    let (Some(make), Some(model)) = (make, model) else {
        return vec![];
    };
    static PROFILES: OnceLock<Vec<Profile>> = OnceLock::new();
    PROFILES
        .get_or_init(|| {
            serde_json::from_str(include_str!(
                "../../../vendor/camera-white-balance/profiles.json"
            ))
            .expect("valid compiled camera WB profiles")
        })
        .iter()
        .find(|profile| {
            profile.make.eq_ignore_ascii_case(make.trim())
                && profile
                    .models
                    .iter()
                    .any(|name| name.eq_ignore_ascii_case(model.trim()))
        })
        .map(|profile| profile.calibrations.clone())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_exact_camera_identity_and_validates_all_profiles() {
        for (make, model) in [
            ("SONY", "ILCE-6400"),
            ("SONY", "ILCE-6400A"),
            ("SONY", "ILCE-7S"),
            ("Canon", "Canon EOS R6"),
            ("Canon", "Canon EOS 5D"),
            ("NIKON CORPORATION", "NIKON D70"),
        ] {
            let profiles = lookup(Some(make), Some(model));
            assert_eq!(profiles.len(), 2, "{model}");
            for p in profiles {
                assert!(crate::color::inverse(p.xyz_to_camera).is_ok());
            }
        }
        assert!(lookup(Some("SONY"), Some("ILCE-64000")).is_empty());
        assert!(lookup(Some("Another"), Some("Canon EOS R6")).is_empty());
        assert!(lookup(None, Some("ILCE-6400")).is_empty());
    }
}
