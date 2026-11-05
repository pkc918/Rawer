//! D65 matrices from the RGB primary definitions (ITU-R BT.2020 / IEC sRGB).
//! Floating scene-linear values may be negative or exceed 1 until output mapping.
pub type Matrix = [[f32; 3]; 3];
pub const REC2020_TO_XYZ: Matrix = [
    [0.636_958, 0.144_616_9, 0.168_880_98],
    [0.262_700_2, 0.677_998_07, 0.059_301_715],
    [0.0, 0.028_072_692, 1.060_985_1],
];
pub const XYZ_TO_SRGB: Matrix = [
    [3.240_97, -1.537_383_2, -0.498_610_76],
    [-0.969_243_65, 1.875_967_5, 0.041_555_06],
    [0.055_630_08, -0.203_976_96, 1.056_971_5],
];
pub const LUMA: [f32; 3] = REC2020_TO_XYZ[1];

pub fn apply(m: Matrix, c: [f32; 3]) -> [f32; 3] {
    m.map(|row| row.iter().zip(c).map(|(a, b)| a * b).sum())
}
pub fn multiply(a: Matrix, b: Matrix) -> Matrix {
    std::array::from_fn(|i| std::array::from_fn(|j| (0..3).map(|k| a[i][k] * b[k][j]).sum()))
}
pub fn inverse(m: Matrix) -> crate::Result<Matrix> {
    let [[a, b, c], [d, e, f], [g, h, i]] = m;
    let det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if !det.is_finite() || det.abs() < 1e-8 {
        return Err("相机颜色矩阵不可逆，无法可靠显影".into());
    }
    Ok([
        [e * i - f * h, c * h - b * i, b * f - c * e],
        [f * g - d * i, a * i - c * g, c * d - a * f],
        [d * h - e * g, b * g - a * h, a * e - b * d],
    ]
    .map(|row| row.map(|x| x / det)))
}
pub fn luminance(c: [f32; 3]) -> f32 {
    c.iter().zip(LUMA).map(|(v, w)| v * w).sum()
}
pub fn encode_srgb(v: f32) -> f32 {
    if v <= 0.003_130_8 {
        12.92 * v
    } else {
        1.055 * v.powf(1.0 / 2.4) - 0.055
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn standard_white_and_matrix_roundtrip() {
        let m = multiply(XYZ_TO_SRGB, REC2020_TO_XYZ);
        for v in apply(m, [1.0; 3]) {
            assert!((v - 1.0).abs() < 2e-6);
        }
        let c = [0.13, 0.7, 1.4];
        let back = apply(inverse(REC2020_TO_XYZ).unwrap(), apply(REC2020_TO_XYZ, c));
        for (a, b) in back.into_iter().zip(c) {
            assert!((a - b).abs() < 1e-6);
        }
        assert!((encode_srgb(0.18) - 0.461_356_1).abs() < 1e-6);
        assert!(inverse([[0.0; 3]; 3]).is_err());
    }
}
