// SPDX-License-Identifier: LGPL-2.1
//! Bounded ISO BMFF sample-table adapter. Still frames only; no burst/movie guessing.
use crate::Cmp1Box;
use rawer_raw::Rect;
type Result<T> = std::result::Result<T, String>;
fn u16be(b: &[u8], p: usize) -> Result<u16> {
    Ok(u16::from_be_bytes(
        b.get(p..p + 2)
            .ok_or("short CR3 field")?
            .try_into()
            .unwrap(),
    ))
}
fn u32be(b: &[u8], p: usize) -> Result<u32> {
    Ok(u32::from_be_bytes(
        b.get(p..p + 4)
            .ok_or("short CR3 field")?
            .try_into()
            .unwrap(),
    ))
}
fn u64be(b: &[u8], p: usize) -> Result<u64> {
    Ok(u64::from_be_bytes(
        b.get(p..p + 8)
            .ok_or("short CR3 field")?
            .try_into()
            .unwrap(),
    ))
}
#[derive(Clone, Copy)]
struct BoxRef<'a> {
    kind: &'a [u8],
    body: &'a [u8],
    start: usize,
    end: usize,
}
fn boxes<'a>(bytes: &'a [u8], base: usize, budget: &mut usize) -> Result<Vec<BoxRef<'a>>> {
    let mut out = vec![];
    let mut p = 0;
    while p < bytes.len() {
        if *budget == 0 {
            return Err("too many CR3 boxes".into());
        }
        *budget -= 1;
        let n = u32be(bytes, p)?;
        let (size, header) = match n {
            0 => (bytes.len() - p, 8),
            1 => (
                usize::try_from(u64be(bytes, p + 8)?).map_err(|_| "CR3 box overflow")?,
                16,
            ),
            _ => (n as usize, 8),
        };
        let end = p.checked_add(size).ok_or("CR3 box overflow")?;
        if size < header || end > bytes.len() {
            return Err("CR3 box escapes parent".into());
        }
        out.push(BoxRef {
            kind: &bytes[p + 4..p + 8],
            body: &bytes[p + header..end],
            start: base + p + header,
            end: base + end,
        });
        p = end;
    }
    Ok(out)
}
fn one<'a>(items: &[BoxRef<'a>], name: &[u8]) -> Result<BoxRef<'a>> {
    items
        .iter()
        .find(|b| b.kind == name)
        .copied()
        .ok_or_else(|| format!("CR3 missing {}", String::from_utf8_lossy(name)))
}
fn child<'a>(item: BoxRef<'a>, name: &[u8], budget: &mut usize) -> Result<BoxRef<'a>> {
    one(&boxes(item.body, item.start, budget)?, name)
}
struct Track<'a> {
    codec: BoxRef<'a>,
    data: &'a [u8],
    children: Vec<BoxRef<'a>>,
}
fn track<'a>(
    raw: &'a [u8],
    item: BoxRef<'a>,
    media: &[BoxRef<'a>],
    budget: &mut usize,
) -> Result<Track<'a>> {
    let mdia = child(item, b"mdia", budget)?;
    let minf = child(mdia, b"minf", budget)?;
    let stbl = child(minf, b"stbl", budget)?;
    let entries = boxes(stbl.body, stbl.start, budget)?;
    let stsd = one(&entries, b"stsd")?;
    if u32be(stsd.body, 0)? != 0 || u32be(stsd.body, 4)? != 1 {
        return Err("multiple CR3 sample descriptions unsupported".into());
    }
    let descriptions = boxes(
        stsd.body.get(8..).ok_or("short stsd")?,
        stsd.start + 8,
        budget,
    )?;
    if descriptions.len() != 1 {
        return Err("ambiguous CR3 description".into());
    }
    let codec = descriptions[0];
    let stsc = one(&entries, b"stsc")?;
    if stsc.body.len() != 20
        || (0..5).any(|i| u32be(stsc.body, i * 4).ok() != Some(if i == 0 { 0 } else { 1 }))
    {
        return Err("CR3 sequences and multi-sample chunks unsupported".into());
    }
    let stsz = one(&entries, b"stsz")?;
    if u32be(stsz.body, 0)? != 0 || u32be(stsz.body, 8)? != 1 {
        return Err("CR3 sequence unsupported".into());
    }
    let fixed = u32be(stsz.body, 4)?;
    let size = if fixed == 0 {
        u32be(stsz.body, 12)?
    } else {
        fixed
    } as usize;
    let offset = if let Ok(v) = one(&entries, b"co64") {
        if u32be(v.body, 0)? != 0 || u32be(v.body, 4)? != 1 {
            return Err("ambiguous co64".into());
        }
        usize::try_from(u64be(v.body, 8)?).map_err(|_| "CR3 sample overflow")?
    } else {
        let v = one(&entries, b"stco")?;
        if u32be(v.body, 0)? != 0 || u32be(v.body, 4)? != 1 {
            return Err("ambiguous stco".into());
        }
        u32be(v.body, 8)? as usize
    };
    let end = offset.checked_add(size).ok_or("CR3 sample overflow")?;
    if !media.iter().any(|m| offset >= m.start && end <= m.end) {
        return Err("CR3 sample outside mdat".into());
    }
    let data = raw.get(offset..end).ok_or("CR3 sample truncated")?;
    let children = if codec.kind == b"CRAW" {
        boxes(
            codec.body.get(82..).ok_or("short CRAW")?,
            codec.start + 82,
            budget,
        )?
    } else {
        vec![]
    };
    Ok(Track {
        codec,
        data,
        children,
    })
}
pub struct Input<'a> {
    pub cmp: Cmp1Box,
    pub data: &'a [u8],
    pub crop: Rect,
    pub cmt1: &'a [u8],
    pub cmt3: &'a [u8],
    pub ctmd: &'a [u8],
}
pub fn read(raw: &[u8]) -> Result<Input<'_>> {
    let mut budget = 8192;
    let top = boxes(raw, 0, &mut budget)?;
    let ftyp = one(&top, b"ftyp")?;
    if ftyp.body.get(..4) != Some(b"crx ") {
        return Err("not a CR3 still file".into());
    }
    let media: Vec<_> = top.iter().filter(|b| b.kind == b"mdat").copied().collect();
    let moov = one(&top, b"moov")?;
    let movie = boxes(moov.body, moov.start, &mut budget)?;
    let mut cmt1 = None;
    let mut cmt3 = None;
    const META: [u8; 16] = [
        0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a,
        0x48,
    ];
    for m in &movie {
        if m.kind == b"uuid" && m.body.get(..16) == Some(&META) {
            let c = boxes(&m.body[16..], m.start + 16, &mut budget)?;
            cmt1 = Some(one(&c, b"CMT1")?.body);
            cmt3 = Some(one(&c, b"CMT3")?.body);
        }
    }
    let mut selected = None;
    let mut ctmd = None;
    for item in movie.iter().filter(|b| b.kind == b"trak") {
        let t = track(raw, *item, &media, &mut budget)?;
        if t.codec.kind == b"CTMD" {
            if ctmd.replace(t.data).is_some() {
                return Err("multiple metadata tracks unsupported".into());
            }
        }
        if let Ok(cmp) = one(&t.children, b"CMP1") {
            let b = cmp.body;
            let width = u32be(b, 8)?;
            let height = u32be(b, 12)?;
            let candidate = (width as u64 * height as u64, t, cmp);
            if selected
                .as_ref()
                .is_none_or(|s: &(u64, Track<'_>, BoxRef<'_>)| candidate.0 > s.0)
            {
                selected = Some(candidate);
            }
        }
    }
    let (_, t, cmp) = selected.ok_or("CR3 has no CRX track")?;
    let b = cmp.body;
    let planes = *b.get(25).ok_or("short CMP1")?;
    let flags = *b.get(26).ok_or("short CMP1")?;
    let bits = *b.get(24).ok_or("short CMP1")?;
    let params = Cmp1Box {
        version: u16be(b, 4)?,
        f_width: u32be(b, 8)?,
        f_height: u32be(b, 12)?,
        tile_width: u32be(b, 16)?,
        tile_height: u32be(b, 20)?,
        n_bits: bits,
        n_planes: planes >> 4,
        enc_type: flags >> 4,
        image_levels: flags & 15,
        mdat_hdr_size: u32be(b, 28)?,
        median_bits: bits,
    };
    if planes & 15 != 0
        || params.n_planes != 4
        || ![0x100, 0x200].contains(&params.version)
        || !(8..=16).contains(&bits)
        || params.enc_type > 3
        || params.image_levels > 3
        || params.f_width == 0
        || params.f_height == 0
        || params.f_width % 2 != 0
        || params.f_height % 2 != 0
        || params.tile_width < 22
        || params.tile_height < 22
        || params.tile_width > params.f_width
        || params.tile_height > params.f_height
        || params.tile_width % 2 != 0
        || params.tile_height % 2 != 0
        || params.f_width.div_ceil(params.tile_width) > 255
        || params.f_height.div_ceil(params.tile_height) > 255
    {
        return Err("unsupported CRX sensor/tiling configuration".into());
    }
    if u32be(b, 32)? & 0x80000000 != 0 {
        return Err("CRM extended encodings unsupported".into());
    }
    let cdi = one(&t.children, b"CDI1")?;
    let iad = one(
        &boxes(
            cdi.body.get(4..).ok_or("short CDI1")?,
            cdi.start + 4,
            &mut budget,
        )?,
        b"IAD1",
    )?;
    if ![0, 2].contains(&u16be(iad.body, 10)?) {
        return Err("unsupported IAD1 crop type".into());
    }
    let x = u16be(iad.body, 16)? as usize;
    let y = u16be(iad.body, 18)? as usize;
    let right = u16be(iad.body, 20)? as usize;
    let bottom = u16be(iad.body, 22)? as usize;
    let crop = Rect::new(
        x,
        y,
        right.checked_sub(x).ok_or("reversed crop")? + 1,
        bottom.checked_sub(y).ok_or("reversed crop")? + 1,
    );
    Ok(Input {
        cmp: params,
        data: t.data,
        crop,
        cmt1: cmt1.ok_or("missing CMT1")?,
        cmt3: cmt3.ok_or("missing CMT3")?,
        ctmd: ctmd.ok_or("missing CTMD")?,
    })
}
