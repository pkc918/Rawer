//! Robertson temperature/tint coordinates, following the method used by Adobe
//! DNG SDK dng_temperature::{Set_xy_coord, Get_xy_coord}. Independently expressed
//! from the published Wyszecki & Stiles isotherm table; no SDK code is bundled.
use crate::color::{self, Matrix};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

fn table() -> &'static [[f64; 4]] {
    static TABLE: OnceLock<Vec<[f64; 4]>> = OnceLock::new();
    TABLE.get_or_init(|| {
        serde_json::from_str(include_str!("temperature-table.json"))
            .expect("valid compiled temperature table")
    })
}
fn direction(slope: f64) -> [f64; 2] {
    let length = slope.hypot(1.0);
    [1.0 / length, slope / length]
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct WhiteBalanceCoordinates {
    pub temperature: f64,
    pub tint: f64,
}
impl WhiteBalanceCoordinates {
    pub fn from_xy([x, y]: [f64; 2]) -> Option<Self> {
        if !x.is_finite() || !y.is_finite() || x <= 0.0 || y <= 0.0 || x + y >= 1.0 {
            return None;
        }
        let denominator = 1.5 - x + 6.0 * y;
        let point = [2.0 * x / denominator, 3.0 * y / denominator];
        let rows = table();
        for pair in rows.windows(2) {
            let [a, b] = [pair[0], pair[1]];
            let [da, db] = [direction(a[3]), direction(b[3])];
            let distance =
                |r: [f64; 4], d: [f64; 2]| -(point[0] - r[1]) * d[1] + (point[1] - r[2]) * d[0];
            let right = distance(b, db);
            if right > 0.0 {
                continue;
            }
            let left = distance(a, da);
            let f = if left <= 0.0 {
                0.0
            } else {
                -right / (left - right)
            };
            let reciprocal = a[0] * f + b[0] * (1.0 - f);
            let temperature = 1e6 / reciprocal;
            let delta = [0, 1].map(|i| point[i] - (a[i + 1] * f + b[i + 1] * (1.0 - f)));
            let axis = [0, 1].map(|i| da[i] * f + db[i] * (1.0 - f));
            let tint = -3000.0 * (delta[0] * axis[0] + delta[1] * axis[1]) / axis[0].hypot(axis[1]);
            return (temperature.is_finite() && tint.is_finite())
                .then_some(Self { temperature, tint });
        }
        None
    }
    pub fn xy(self) -> [f64; 2] {
        let reciprocal = 1e6 / self.temperature;
        let pair = table()
            .windows(2)
            .find(|p| reciprocal <= p[1][0])
            .unwrap_or(&table()[table().len() - 2..]);
        let [a, b] = [pair[0], pair[1]];
        let f = (reciprocal - a[0]) / (b[0] - a[0]);
        let [da, db] = [direction(a[3]), direction(b[3])];
        let axis = [0, 1].map(|i| da[i] * (1.0 - f) + db[i] * f);
        let length = axis[0].hypot(axis[1]);
        let [u, v] = [0, 1]
            .map(|i| a[i + 1] * (1.0 - f) + b[i + 1] * f - axis[i] / length * self.tint / 3000.0);
        let denominator = 2.0 * u - 8.0 * v + 4.0;
        [3.0 * u / denominator, 2.0 * v / denominator]
    }
    pub fn xyz(self) -> [f32; 3] {
        let [x, y] = self.xy();
        [(x / y) as f32, 1.0, ((1.0 - x - y) / y) as f32]
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteBalanceCalibration {
    pub temperature: f64,
    pub xyz_to_camera: Matrix,
    pub camera_calibration: Matrix,
    pub analog_balance: [f32; 3],
}
pub(crate) fn calibration_at(
    calibrations: &[WhiteBalanceCalibration],
    temperature: f64,
) -> Option<Matrix> {
    let a = calibrations.first()?;
    let b = calibrations.get(1).unwrap_or(a);
    let span = 1.0 / b.temperature - 1.0 / a.temperature;
    let weight = if span.abs() < 1e-12 {
        0.0
    } else {
        ((1.0 / temperature - 1.0 / a.temperature) / span).clamp(0.0, 1.0) as f32
    };
    let interpolate = |a: Matrix, b: Matrix| {
        std::array::from_fn(|r| {
            std::array::from_fn(|c| a[r][c] * (1.0 - weight) + b[r][c] * weight)
        })
    };
    let matrix = color::multiply(
        interpolate(a.camera_calibration, b.camera_calibration),
        interpolate(a.xyz_to_camera, b.xyz_to_camera),
    );
    Some(std::array::from_fn(|r| {
        matrix[r].map(|v| v * a.analog_balance[r])
    }))
}
pub(crate) fn coordinates_for_neutral(
    calibrations: &[WhiteBalanceCalibration],
    neutral: [f32; 3],
) -> Option<WhiteBalanceCoordinates> {
    if neutral.iter().any(|v| !v.is_finite() || *v <= 0.0) {
        return None;
    }
    let mut temperature = 5000.0;
    for _ in 0..64 {
        let matrix = calibration_at(calibrations, temperature)?;
        let xyz = color::apply(color::inverse(matrix).ok()?, neutral);
        let sum = xyz.iter().sum::<f32>();
        if !sum.is_finite() || sum <= 0.0 {
            return None;
        }
        let next =
            WhiteBalanceCoordinates::from_xy([(xyz[0] / sum) as f64, (xyz[1] / sum) as f64])?;
        if (next.temperature - temperature).abs() < 0.01 {
            return Some(next);
        }
        // Damping in reciprocal temperature avoids oscillation between two
        // illuminant profiles while preserving the calibrated fixed point.
        temperature = 2.0 / (1.0 / temperature + 1.0 / next.temperature);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn standard_whites_and_inverse_coordinates() {
        let d65 = WhiteBalanceCoordinates::from_xy([0.3127, 0.3290]).unwrap();
        assert!((d65.temperature - 6504.0).abs() < 5.0);
        assert!((d65.tint - 9.77).abs() < 0.1);
        for temperature in [2000.0, 2856.0, 3200.0, 5000.0, 6504.0, 10000.0, 50000.0] {
            for tint in [-10.0, 0.0, 10.0] {
                let xy = WhiteBalanceCoordinates { temperature, tint }.xy();
                let result = WhiteBalanceCoordinates::from_xy(xy)
                    .unwrap_or_else(|| panic!("{temperature} {tint} {xy:?}"));
                assert!(
                    (result.temperature - temperature).abs() / temperature < 0.003,
                    "{temperature} {tint} {result:?}"
                );
                assert!((result.tint - tint).abs() < 0.1);
            }
        }
        for xy in [[0.0, 0.0], [f64::NAN, 0.3], [0.8, 0.8]] {
            assert!(WhiteBalanceCoordinates::from_xy(xy).is_none());
        }
        assert!(coordinates_for_neutral(&[], [1.0; 3]).is_none());
    }
    #[test]
    fn dual_illuminants_include_camera_calibration_and_analog_balance() {
        let profile = |temperature, xyz_to_camera, camera_calibration| WhiteBalanceCalibration {
            temperature,
            xyz_to_camera,
            camera_calibration,
            analog_balance: [1.1, 1.0, 0.9],
        };
        let profiles = vec![
            profile(
                2856.0,
                [[0.8, 0.1, 0.0], [0.0, 1.0, 0.0], [0.0, 0.1, 0.7]],
                [[1.1, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 0.9]],
            ),
            profile(
                6504.0,
                [[0.9, 0.0, 0.0], [0.1, 0.9, 0.0], [0.0, 0.0, 1.1]],
                [[0.9, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.1]],
            ),
        ];
        let point = WhiteBalanceCoordinates {
            temperature: 4500.0,
            tint: 15.0,
        };
        let neutral = color::apply(calibration_at(&profiles, 4500.0).unwrap(), point.xyz());
        let recovered = coordinates_for_neutral(&profiles, neutral).unwrap();
        assert!((recovered.temperature - point.temperature).abs() < 1.0);
        assert!((recovered.tint - point.tint).abs() < 0.1);
    }
}
