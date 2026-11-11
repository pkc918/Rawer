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
/// Rendering inputs already required to develop the sensor. No temperature or
/// tint is estimated, sampled or stored during initialization.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteBalanceInput {
    pub camera_to_working: Matrix,
    pub xyz_to_camera: Matrix,
    pub as_shot_gains: [f32; 3],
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
        let gains = if let Some(kelvin) = kelvin {
            let mut uv = locus_uv(kelvin);
            let direction = tint_direction(kelvin);
            for i in 0..2 {
                uv[i] += direction[i] * tint.unwrap_or(0.0) / -3000.0;
            }
            let xyz = [
                1.5 * uv[0] / uv[1],
                1.0,
                (6.0 - 1.5 * uv[0] - 15.0 * uv[1]) / (3.0 * uv[1]),
            ];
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
            // With no source Kelvin coordinate, tint alone is a user offset
            // from the decoder WB, never an estimated source Tint value.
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
