use crate::temperature::{WhiteBalanceCalibration, WhiteBalanceCoordinates, calibration_at};
use crate::{
    Result,
    color::{self, Matrix},
};
use serde::{Deserialize, Serialize};

pub const MIN_KELVIN: f32 = 2000.0;
pub const MAX_KELVIN: f32 = 50000.0;
pub const IDENTITY: Matrix = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

/// Immutable source calibration and its Robertson temperature/tint coordinates.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteBalanceInput {
    pub camera_to_working: Matrix,
    pub xyz_to_camera: Matrix,
    pub as_shot_gains: [f32; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub as_shot: Option<WhiteBalanceCoordinates>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub calibrations: Vec<WhiteBalanceCalibration>,
}

impl WhiteBalanceInput {
    /// Called only for user edits. An untouched image keeps the decoder's WB.
    pub fn matrix(&self, kelvin: Option<f32>, tint: Option<f32>) -> Result<Matrix> {
        if kelvin.is_none() && tint.is_none() {
            return Ok(IDENTITY);
        }
        if kelvin.is_some_and(|k| !k.is_finite() || !(MIN_KELVIN..=MAX_KELVIN).contains(&k)) {
            return Err("色温必须在 2000 到 50000 K 之间".into());
        }
        if tint.is_some_and(|t| !t.is_finite() || t.abs() > 150.0) {
            return Err("色调必须在 -150 到 150 之间".into());
        }
        let gains = if let Some(source) = self.as_shot {
            let target = WhiteBalanceCoordinates {
                temperature: kelvin.map(f64::from).unwrap_or(source.temperature),
                tint: tint.map(f64::from).unwrap_or(source.tint),
            };
            if (target.temperature - source.temperature).abs() < 0.01
                && (target.tint - source.tint).abs() < 0.001
            {
                return Ok(IDENTITY);
            }
            let response = |point: WhiteBalanceCoordinates| {
                let matrix = calibration_at(&self.calibrations, point.temperature)
                    .unwrap_or(self.xyz_to_camera);
                color::apply(matrix, point.xyz())
            };
            let base = response(source);
            let next = response(target);
            if base
                .iter()
                .chain(&next)
                .any(|v| !v.is_finite() || *v <= 0.0)
            {
                return Err("此色温与色调组合超出相机的可标定范围".into());
            }
            std::array::from_fn(|i| (next[1] / next[i]) / (base[1] / base[i]))
        } else if let Some(kelvin) = kelvin {
            let xyz = WhiteBalanceCoordinates {
                temperature: kelvin as f64,
                tint: tint.unwrap_or(0.0) as f64,
            }
            .xyz();
            let camera = color::apply(self.xyz_to_camera, xyz);
            if camera
                .iter()
                .chain(&self.as_shot_gains)
                .any(|v| !v.is_finite() || *v <= 0.0)
            {
                return Err("此色温与色调组合超出相机的可标定范围".into());
            }
            std::array::from_fn(|i| {
                camera[1] / camera[i] / (self.as_shot_gains[i] / self.as_shot_gains[1])
            })
        } else {
            [1.0, 2.0_f32.powf(-tint.unwrap_or(0.0) / 200.0), 1.0]
        };
        let scaled = std::array::from_fn(|row| {
            std::array::from_fn(|col| self.camera_to_working[row][col] * gains[col])
        });
        Ok(color::multiply(
            scaled,
            color::inverse(self.camera_to_working)?,
        ))
    }
}
