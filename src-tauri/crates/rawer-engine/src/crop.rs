use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CropSettings {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub angle: f64,
    pub aspect: Option<f64>,
    pub locked: bool,
}
impl CropSettings {
    pub fn validate(&self) -> crate::Result<()> {
        if ![self.x, self.y, self.width, self.height, self.angle]
            .iter()
            .all(|v| v.is_finite())
            || self.x < 0.0
            || self.y < 0.0
            || self.width <= 0.0
            || self.height <= 0.0
            || self.x + self.width > 1.0 + 1e-7
            || self.y + self.height > 1.0 + 1e-7
            || self.angle.abs() > 45.0
            || self
                .aspect
                .is_some_and(|v| !v.is_finite() || v <= 0.0 || v > 100.0)
        {
            return Err("裁剪参数无效".into());
        }
        Ok(())
    }
}
