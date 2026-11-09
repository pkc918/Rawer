//! macOS system RAW session. Retains the sensor-backed filter so primary edits
//! occur before Apple's view transform, never on a baked 8/16-bit image.
use crate::{Adjustments, LinearImage, Result, color};
use std::{
    ffi::{CStr, CString, c_char, c_void},
    path::Path,
    ptr::NonNull,
};

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct SystemRawInfo {
    pub width: u32,
    pub height: u32,
    pub temperature: f32,
    pub tint: f32,
    pub baseline_exposure: f32,
    pub boost: f32,
    pub shadow_bias: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SystemRawControls {
    exposure: f32,
    kelvin: f32,
    temperature: f32,
    tint: f32,
    contrast: f32,
    highlights: f32,
    shadows: f32,
    whites: f32,
    blacks: f32,
    saturation: f32,
    vibrance: f32,
}
impl From<&Adjustments> for SystemRawControls {
    fn from(p: &Adjustments) -> Self {
        Self {
            exposure: p.exposure,
            kelvin: p.temperature_kelvin.unwrap_or(0.0),
            temperature: if p.temperature_kelvin.is_some() {
                0.0
            } else {
                p.temperature
            },
            tint: p.tint,
            contrast: p.contrast,
            highlights: p.highlights,
            shadows: p.shadows,
            whites: p.whites,
            blacks: p.blacks,
            saturation: p.saturation,
            vibrance: p.vibrance,
        }
    }
}
unsafe extern "C" {
    fn rawer_system_open(
        path: *const c_char,
        info: *mut SystemRawInfo,
        error: *mut c_char,
        size: usize,
    ) -> *mut c_void;
    fn rawer_system_render(
        handle: *mut c_void,
        controls: *const SystemRawControls,
        rgba: *mut f32,
        error: *mut c_char,
        size: usize,
    ) -> i32;
    fn rawer_system_close(handle: *mut c_void);
}
pub struct SystemRawSession {
    handle: NonNull<c_void>,
    pub info: SystemRawInfo,
}
// Core Image objects have no main-thread affinity. All access requires &mut self
// and the application serializes sessions through its rendering-service mutex.
unsafe impl Send for SystemRawSession {}

fn error_message(bytes: &[c_char]) -> String {
    unsafe { CStr::from_ptr(bytes.as_ptr()) }
        .to_string_lossy()
        .into_owned()
}
impl SystemRawSession {
    pub fn open(path: &Path) -> Result<Self> {
        if std::fs::metadata(path).map_err(|e| e.to_string())?.len() > 256 * 1024 * 1024 {
            return Err("RAW 文件超过 256 MiB 的处理上限".into());
        }
        let path = CString::new(path.as_os_str().as_encoded_bytes()).map_err(|e| e.to_string())?;
        let mut info = SystemRawInfo::default();
        let mut error = [0; 1024];
        let handle =
            unsafe { rawer_system_open(path.as_ptr(), &mut info, error.as_mut_ptr(), error.len()) };
        let handle = NonNull::new(handle).ok_or_else(|| error_message(&error))?;
        Ok(Self { handle, info })
    }

    pub fn render(&mut self, values: &Adjustments) -> Result<LinearImage> {
        values.validate()?;
        if values.tint_absolute.is_some() {
            return Err("Apple 对照工具不支持 Rawer 的绝对色调标定".into());
        }
        let controls = SystemRawControls::from(values);
        let mut rgba = vec![[0.0_f32; 4]; self.info.width as usize * self.info.height as usize];
        let mut error = [0; 1024];
        let ok = unsafe {
            rawer_system_render(
                self.handle.as_ptr(),
                &controls,
                rgba.as_mut_ptr().cast(),
                error.as_mut_ptr(),
                error.len(),
            )
        };
        if ok == 0 {
            return Err(error_message(&error));
        }
        let to_working =
            color::inverse(color::multiply(color::XYZ_TO_SRGB, color::REC2020_TO_XYZ))?;
        let pixels = rgba
            .into_iter()
            .map(|p| color::apply(to_working, [p[0], p[1], p[2]]))
            .collect();
        let mut image = LinearImage::new(self.info.width, self.info.height, pixels)?;
        image.system_rendered = true;
        Ok(image)
    }
}
impl Drop for SystemRawSession {
    fn drop(&mut self) {
        unsafe { rawer_system_close(self.handle.as_ptr()) };
    }
}
