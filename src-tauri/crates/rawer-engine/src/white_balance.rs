use crate::{
    Result,
    color::{self, Matrix},
};
use serde::{Deserialize, Serialize};

pub const MIN_KELVIN: f32 = 2000.0;
pub const MAX_KELVIN: f32 = 50000.0;
pub const IDENTITY: Matrix = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];

// Scientific Planckian-locus data: reciprocal megakelvin, CIE 1960 u, v.
// Robertson (1968), tabulated in Wyszecki & Stiles, Color Science, table 1(3.11).
// https://colour.readthedocs.io/en/latest/_modules/colour/temperature/robertson1968.html
const LOCUS: &[[f32; 3]] = &[
    [20.0, 0.18133, 0.26846],
    [30.0, 0.18208, 0.27119],
    [40.0, 0.18293, 0.27407],
    [50.0, 0.18388, 0.27709],
    [60.0, 0.18494, 0.28021],
    [70.0, 0.18611, 0.28342],
    [80.0, 0.18740, 0.28668],
    [90.0, 0.18880, 0.28997],
    [100.0, 0.19032, 0.29326],
    [125.0, 0.19462, 0.30141],
    [150.0, 0.19962, 0.30921],
    [175.0, 0.20525, 0.31647],
    [200.0, 0.21142, 0.32312],
    [225.0, 0.21807, 0.32909],
    [250.0, 0.22511, 0.33439],
    [275.0, 0.23247, 0.33904],
    [300.0, 0.24010, 0.34308],
    [325.0, 0.24792, 0.34655],
    [350.0, 0.25591, 0.34951],
    [375.0, 0.26400, 0.35200],
    [400.0, 0.27218, 0.35407],
    [425.0, 0.28039, 0.35577],
    [450.0, 0.28863, 0.35714],
    [475.0, 0.29685, 0.35823],
    [500.0, 0.30505, 0.35907],
];
const ISOTHERM_SLOPES: &[f32] = &[
    -0.26876, -0.28539, -0.30470, -0.32675, -0.35156, -0.37915, -0.40955, -0.44278, -0.47888,
    -0.58204, -0.70471, -0.84901, -1.0182, -1.2168, -1.4512, -1.7298, -2.0637, -2.4681, -2.9641,
    -3.5814, -4.3633, -5.3762, -6.7262, -8.5955, -11.324,
];

fn locus_uv(kelvin: f32) -> [f32; 2] {
    let mired = 1_000_000.0 / kelvin.clamp(MIN_KELVIN, MAX_KELVIN);
    let pair = LOCUS.windows(2).find(|p| mired <= p[1][0]).unwrap();
    let t = (mired - pair[0][0]) / (pair[1][0] - pair[0][0]);
    [1, 2].map(|i| pair[0][i] + t * (pair[1][i] - pair[0][i]))
}

// DNG temperature/tint convention: signed distance along the Robertson
// isotherm in CIE 1960 uv, scaled by -3000. This is a calibrated coordinate,
// not a camera MakerNote tint copied into another renderer's units.
fn tint_direction(kelvin: f32) -> [f32; 2] {
    let mired = 1_000_000.0 / kelvin.clamp(MIN_KELVIN, MAX_KELVIN);
    let index = LOCUS.windows(2).position(|p| mired <= p[1][0]).unwrap();
    let t = (mired - LOCUS[index][0]) / (LOCUS[index + 1][0] - LOCUS[index][0]);
    let vectors = [index, index + 1].map(|i| {
        let length = 1.0_f32.hypot(ISOTHERM_SLOPES[i]);
        [1.0 / length, ISOTHERM_SLOPES[i] / length]
    });
    let v: [f32; 2] = std::array::from_fn(|i| vectors[0][i] + (vectors[1][i] - vectors[0][i]) * t);
    let length = v[0].hypot(v[1]);
    v.map(|v| v / length)
}
fn estimate_tint(uv: [f32; 2], kelvin: f32) -> f32 {
    let locus = locus_uv(kelvin);
    let direction = tint_direction(kelvin);
    -3000.0 * ((uv[0] - locus[0]) * direction[0] + (uv[1] - locus[1]) * direction[1])
}

fn xyz_to_uv(xyz: [f32; 3]) -> Result<[f32; 2]> {
    if xyz.iter().any(|v| !v.is_finite() || *v <= 0.0) {
        return Err("拍摄白平衡无法换算为有效色温".into());
    }
    let d = xyz[0] + 15.0 * xyz[1] + 3.0 * xyz[2];
    Ok([4.0 * xyz[0] / d, 6.0 * xyz[1] / d])
}

fn estimate_kelvin(uv: [f32; 2]) -> Result<f32> {
    // Robertson isotherm crossing, not nearest-point projection onto the locus.
    let distance = |i: usize| {
        ((uv[1] - LOCUS[i][2]) - (uv[0] - LOCUS[i][1]) * ISOTHERM_SLOPES[i])
            / (1.0 + ISOTHERM_SLOPES[i].powi(2)).sqrt()
    };
    for (i, pair) in LOCUS.windows(2).enumerate() {
        let left = distance(i);
        let right = distance(i + 1);
        if right <= 0.0 || i + 2 == LOCUS.len() {
            let t = if left <= 0.0 {
                0.0
            } else if right >= 0.0 {
                1.0
            } else {
                left / (left - right)
            };
            let delta = [
                uv[0] - (pair[0][1] + t * (pair[1][1] - pair[0][1])),
                uv[1] - (pair[0][2] + t * (pair[1][2] - pair[0][2])),
            ];
            if delta[0].hypot(delta[1]) > 0.05 {
                return Err("拍摄白平衡偏离可标定的色温范围".into());
            }
            return Ok((1_000_000.0 / (pair[0][0] + t * (pair[1][0] - pair[0][0]))).round());
        }
    }
    Err("无法换算色温".into())
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteBalanceSample {
    pub temperature_kelvin: f32,
    pub camera_gains: [f32; 3],
    #[serde(default)]
    pub camera_neutral: [f32; 3],
    #[serde(default)]
    pub tint_direction: [f32; 3],
}

/// One per-photo calibration, shared unchanged with the GPU client. Camera-space
/// gain ratios are sampled in reciprocal K; both CPU and GPU use interpolation.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteBalanceCalibration {
    pub as_shot_temperature_kelvin: f32,
    #[serde(default)]
    pub as_shot_tint: f32,
    #[serde(default)]
    pub as_shot_gains: [f32; 3],
    pub camera_to_working: Matrix,
    pub working_to_camera: Matrix,
    pub samples: Vec<WhiteBalanceSample>,
    pub legacy_temperatures: Vec<f32>,
    #[serde(default)]
    pub legacy_tints: Vec<Option<f32>>,
}

impl WhiteBalanceCalibration {
    pub fn new(
        xyz_to_camera: Matrix,
        camera_to_working: Matrix,
        as_shot: [f32; 3],
    ) -> Result<Self> {
        Self::with_profiles(vec![(6504.0, xyz_to_camera)], camera_to_working, as_shot)
    }

    pub fn with_profiles(
        mut profiles: Vec<(f32, Matrix)>,
        camera_to_working: Matrix,
        as_shot: [f32; 3],
    ) -> Result<Self> {
        if profiles.is_empty() {
            return Err("缺少相机色温校准矩阵".into());
        }
        profiles.sort_by(|a, b| a.0.total_cmp(&b.0));
        let working_to_camera = color::inverse(camera_to_working)?;
        let neutral = as_shot.map(|v| 1.0 / v);
        let original_uv = neutral_white_point(&profiles, neutral)?;
        let as_shot_temperature_kelvin = estimate_kelvin(original_uv)?;
        let as_shot_tint = estimate_tint(original_uv, as_shot_temperature_kelvin);
        let original_locus = locus_uv(as_shot_temperature_kelvin);
        let residual = [
            original_uv[0] - original_locus[0],
            original_uv[1] - original_locus[1],
        ];
        let mut temperatures: Vec<f32> = (0..=128)
            .map(|i| 1_000_000.0 / (500.0 - i as f32 * 480.0 / 128.0))
            .collect();
        temperatures.push(as_shot_temperature_kelvin);
        temperatures.sort_by(f32::total_cmp);
        temperatures.dedup();
        let mut samples = Vec::with_capacity(temperatures.len());
        for temperature_kelvin in temperatures {
            let mut uv = locus_uv(temperature_kelvin);
            uv[0] += residual[0];
            uv[1] += residual[1];
            let xyz = [
                1.5 * uv[0] / uv[1],
                1.0,
                (6.0 - 1.5 * uv[0] - 15.0 * uv[1]) / (3.0 * uv[1]),
            ];
            let camera = color::apply(interpolate_profile(&profiles, temperature_kelvin), xyz);
            if camera.iter().any(|v| !v.is_finite()) {
                return Err("相机色温标定产生了无效数值".into());
            }
            let camera_gains = if temperature_kelvin == as_shot_temperature_kelvin {
                [1.0; 3]
            } else if camera.iter().any(|v| *v <= 0.0) {
                // An impossible remote temperature must not discard a valid
                // as-shot white point. Reject it only if the user requests it.
                [0.0; 3]
            } else {
                std::array::from_fn(|i| (camera[1] / camera[i]) / (as_shot[i] / as_shot[1]))
            };
            samples.push(WhiteBalanceSample {
                temperature_kelvin,
                camera_gains,
                camera_neutral: camera.map(|v| v * uv[1]),
                tint_direction: {
                    let [u, v] = tint_direction(temperature_kelvin);
                    color::apply(
                        interpolate_profile(&profiles, temperature_kelvin),
                        [1.5 * u, v, (-1.5 * u - 15.0 * v) / 3.0],
                    )
                    .map(|v| v / -3000.0)
                },
            });
        }
        // Display old relative edits in K without changing their existing pixels.
        let legacy_temperatures = (-100..=100)
            .map(|offset| {
                let scale = 2.0_f32.powf(offset as f32 / 200.0);
                let camera = color::apply(working_to_camera, [1.0 / scale, 1.0, scale]);
                neutral_white_point(&profiles, std::array::from_fn(|i| camera[i] / as_shot[i]))
                    .and_then(estimate_kelvin)
                    .unwrap_or(as_shot_temperature_kelvin)
            })
            .collect();
        let legacy_tints = (-100..=100)
            .map(|offset| {
                let camera = color::apply(
                    working_to_camera,
                    [1.0, 2.0_f32.powf(offset as f32 / 200.0), 1.0],
                );
                neutral_white_point(&profiles, std::array::from_fn(|i| camera[i] / as_shot[i]))
                    .ok()
                    .and_then(|uv| estimate_kelvin(uv).ok().map(|k| estimate_tint(uv, k)))
            })
            .collect();
        Ok(Self {
            as_shot_temperature_kelvin,
            as_shot_tint,
            as_shot_gains: as_shot,
            camera_to_working,
            working_to_camera,
            samples,
            legacy_temperatures,
            legacy_tints,
        })
    }

    pub fn matrix(&self, kelvin: f32) -> Result<Matrix> {
        self.matrix_with_tint(kelvin, None)
    }

    pub fn matrix_with_tint(&self, kelvin: f32, tint: Option<f32>) -> Result<Matrix> {
        if !kelvin.is_finite() || !(MIN_KELVIN..=MAX_KELVIN).contains(&kelvin) {
            return Err("色温必须在 2000 到 50000 K 之间".into());
        }
        if tint.is_some_and(|v| !v.is_finite() || v.abs() > 150.0) {
            return Err("色调必须在 -150 到 150 之间".into());
        }
        if (kelvin - self.as_shot_temperature_kelvin).abs() < 0.5
            && tint.is_none_or(|v| (v - self.as_shot_tint).abs() < 0.005)
        {
            return Ok(IDENTITY);
        }
        let pair = self
            .samples
            .windows(2)
            .find(|p| kelvin <= p[1].temperature_kelvin)
            .ok_or("色温校准数据不完整")?;
        let t = ((1.0 / kelvin) - 1.0 / pair[0].temperature_kelvin)
            / ((1.0 / pair[1].temperature_kelvin) - 1.0 / pair[0].temperature_kelvin);
        let gains: [f32; 3] = if let Some(tint) = tint {
            let camera: [f32; 3] = std::array::from_fn(|i| {
                let a = pair[0].camera_neutral[i]
                    + (tint - self.as_shot_tint) * pair[0].tint_direction[i];
                let b = pair[1].camera_neutral[i]
                    + (tint - self.as_shot_tint) * pair[1].tint_direction[i];
                a + (b - a) * t
            });
            if camera
                .iter()
                .chain(&self.as_shot_gains)
                .any(|v| !v.is_finite() || *v <= 0.0)
            {
                return Err("此色温与色调组合超出相机的可标定范围".into());
            }
            std::array::from_fn(|i| {
                (camera[1] / camera[i]) / (self.as_shot_gains[i] / self.as_shot_gains[1])
            })
        } else {
            if pair
                .iter()
                .any(|p| p.camera_gains.iter().any(|v| *v <= 0.0))
            {
                return Err("此色温超出相机的可标定范围".into());
            }
            std::array::from_fn(|i| {
                pair[0].camera_gains[i] + t * (pair[1].camera_gains[i] - pair[0].camera_gains[i])
            })
        };
        let scaled: Matrix = std::array::from_fn(|row| {
            std::array::from_fn(|col| self.camera_to_working[row][col] * gains[col])
        });
        Ok(color::multiply(scaled, self.working_to_camera))
    }
}

// DNG-style interpolation in reciprocal temperature. The camera neutral and
// matrix depend on one another, so solve the as-shot white point iteratively.
fn interpolate_profile(profiles: &[(f32, Matrix)], kelvin: f32) -> Matrix {
    if profiles.len() == 1 || kelvin <= profiles[0].0 {
        return profiles[0].1;
    }
    let Some(pair) = profiles.windows(2).find(|p| kelvin <= p[1].0) else {
        return profiles.last().unwrap().1;
    };
    let t = (1.0 / kelvin - 1.0 / pair[0].0) / (1.0 / pair[1].0 - 1.0 / pair[0].0);
    std::array::from_fn(|row| {
        std::array::from_fn(|col| {
            pair[0].1[row][col] + t * (pair[1].1[row][col] - pair[0].1[row][col])
        })
    })
}

fn neutral_white_point(profiles: &[(f32, Matrix)], neutral: [f32; 3]) -> Result<[f32; 2]> {
    let mut temperature = 5000.0;
    let mut uv = [0.0; 2];
    for _ in 0..30 {
        uv = xyz_to_uv(color::apply(
            color::inverse(interpolate_profile(profiles, temperature))?,
            neutral,
        ))?;
        let next = estimate_kelvin(uv)?;
        if (next - temperature).abs() < 0.5 {
            return Ok(uv);
        }
        // Damping avoids oscillation with strongly different dual illuminants.
        temperature = 0.5 * (temperature + next);
    }
    Ok(uv)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn calibrated_tint_recovers_the_original_white_point_and_preserves_reset() {
        for (kelvin, tint) in [(3200.0, -25.0), (4800.0, 50.0), (6500.0, 10.0)] {
            let mut uv = locus_uv(kelvin);
            let direction = tint_direction(kelvin);
            for i in 0..2 {
                uv[i] += direction[i] * tint / -3000.0;
            }
            let camera = [1.5 * uv[0], uv[1], (6.0 - 1.5 * uv[0] - 15.0 * uv[1]) / 3.0];
            let wb = camera.map(|v| camera[1] / v);
            let c = WhiteBalanceCalibration::new(IDENTITY, IDENTITY, wb).unwrap();
            assert!((c.as_shot_temperature_kelvin - kelvin).abs() < 20.0);
            assert!(
                (c.as_shot_tint - tint).abs() < 0.25,
                "{tint}: {}",
                c.as_shot_tint
            );
            assert_eq!(
                c.matrix_with_tint(c.as_shot_temperature_kelvin, Some(c.as_shot_tint))
                    .unwrap(),
                IDENTITY
            );
            let changed = c
                .matrix_with_tint(c.as_shot_temperature_kelvin, Some(c.as_shot_tint + 10.0))
                .unwrap();
            assert_ne!(changed, IDENTITY);
            assert!(changed.iter().flatten().all(|v| v.is_finite()));
        }
    }
    #[test]
    fn dual_illuminant_calibration_recovers_a_known_light_source() {
        let profiles = vec![
            (2856.0, IDENTITY),
            (
                6504.0,
                [[0.7, 0.05, 0.01], [0.02, 1.1, 0.01], [0.01, 0.02, 1.3]],
            ),
        ];
        for kelvin in [3200.0, 4500.0, 6000.0] {
            let [u, v] = locus_uv(kelvin);
            let xyz = [1.5 * u / v, 1.0, (6.0 - 1.5 * u - 15.0 * v) / (3.0 * v)];
            let neutral = color::apply(interpolate_profile(&profiles, kelvin), xyz);
            let wb = neutral.map(|channel| neutral[1] / channel);
            let calibration =
                WhiteBalanceCalibration::with_profiles(profiles.clone(), IDENTITY, wb).unwrap();
            assert!(
                (calibration.as_shot_temperature_kelvin - kelvin).abs() < 15.0,
                "{kelvin}: {}",
                calibration.as_shot_temperature_kelvin
            );
        }
    }

    #[test]
    fn white_points_roundtrip_and_kelvin_changes_camera_gains() {
        for kelvin in [2000.0, 2850.0, 5000.0, 6500.0, 10000.0, 50000.0] {
            assert!((estimate_kelvin(locus_uv(kelvin)).unwrap() - kelvin).abs() <= 1.0);
        }
        let calibration = WhiteBalanceCalibration::new(
            color::inverse(color::REC2020_TO_XYZ).unwrap(),
            IDENTITY,
            [1.0; 3],
        )
        .unwrap();
        assert!((calibration.as_shot_temperature_kelvin - 6500.0).abs() < 100.0);
        assert_eq!(
            calibration
                .matrix(calibration.as_shot_temperature_kelvin)
                .unwrap(),
            IDENTITY
        );
        let cool = color::apply(calibration.matrix(2500.0).unwrap(), [1.0; 3]);
        let warm = color::apply(calibration.matrix(10000.0).unwrap(), [1.0; 3]);
        assert!(cool[2] > cool[0]);
        assert!(warm[0] > warm[2]);
        assert!(calibration.matrix(1999.0).is_err());
        assert!(calibration.matrix(f32::NAN).is_err());
    }
}
