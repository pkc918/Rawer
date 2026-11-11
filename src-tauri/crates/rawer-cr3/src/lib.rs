// SPDX-License-Identifier: LGPL-2.1
//! Canon CR3 container and CRX sensor decoding only. No colour rendering lives here.
mod container;
mod crx;
mod metadata;
use rawer_raw::{BlackLevels, Cfa, ColorInfo, Limits, RawFormat, Sensor};

#[derive(Debug, Clone)]
pub struct Cmp1Box {
    pub version: u16,
    pub f_width: u32,
    pub f_height: u32,
    pub tile_width: u32,
    pub tile_height: u32,
    pub n_bits: u8,
    pub n_planes: u8,
    pub enc_type: u8,
    pub image_levels: u8,
    pub mdat_hdr_size: u32,
    pub median_bits: u8,
}

pub fn bit_depth(bytes: &[u8]) -> Result<u8, String> {
    Ok(container::read(bytes)?.cmp.n_bits)
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Sensor, String> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| decode_inner(bytes, limits)))
        .map_err(|_| "CR3/CRX stream is malformed or uses an unsupported encoding".to_string())?
}
fn decode_inner(bytes: &[u8], limits: &Limits) -> Result<Sensor, String> {
    let input = container::read(bytes)?;
    let cmp = input.cmp;
    limits
        .check(cmp.f_width as u64, cmp.f_height as u64, 16)
        .map_err(|e| e.to_string())?;
    let info = metadata::read(input.cmt1, input.cmt3, input.ctmd)?;
    let crop = input.crop;
    if crop.width == 0
        || crop.height == 0
        || crop
            .x
            .checked_add(crop.width)
            .is_none_or(|v| v > cmp.f_width as usize)
        || crop
            .y
            .checked_add(crop.height)
            .is_none_or(|v| v > cmp.f_height as usize)
    {
        return Err("CR3 crop is outside the sensor".into());
    }
    if cmp.mdat_hdr_size as usize >= input.data.len() || cmp.mdat_hdr_size > 1024 * 1024 {
        return Err("CRX header exceeds sample or supported header budget".into());
    }
    let data = crx::decompress_crx_image(input.data, &cmp).map_err(|e| e.to_string())?;
    if data.len() != cmp.f_width as usize * cmp.f_height as usize {
        return Err("CRX output dimensions disagree".into());
    }
    let black = (0..4)
        .map(|i| info.black[((i / 2 + crop.y) % 2) * 2 + (i % 2 + crop.x) % 2] as f32)
        .collect();
    Ok(Sensor {
        format: RawFormat::Cr3,
        make: info.make,
        model: info.model,
        width: cmp.f_width as usize,
        height: cmp.f_height as usize,
        samples: 1,
        data,
        cfa: Cfa::bayer("RGGB"),
        linearization: None,
        black: BlackLevels {
            rows: 2,
            cols: 2,
            values: black,
            delta_h: vec![],
            delta_v: vec![],
        },
        white: [info.white as f32; 3],
        active: crop,
        crop,
        color: ColorInfo::default(),
        camera_wb: Some(info.wb),
        orientation: info.orientation,
        baseline_exposure: 0.0,
        gain_maps: vec![],
        tone_curve: vec![],
        black_point: 0.0,
        warnings: vec![],
    })
}
