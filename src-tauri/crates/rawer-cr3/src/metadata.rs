// SPDX-License-Identifier: LGPL-2.1
//! Canon metadata layout rules follow rawler 0.8.0 and Canon CR3 documentation.
//! Reads recorded values only: no inferred Kelvin, black level or white balance.
type Result<T> = std::result::Result<T, String>;
struct Tiff<'a> {
    bytes: &'a [u8],
    little: bool,
    ifd: usize,
}
impl<'a> Tiff<'a> {
    fn new(bytes: &'a [u8]) -> Result<Self> {
        let mut t = Self {
            bytes,
            little: true,
            ifd: 0,
        };
        if matches!(bytes.get(..2), Some(b"II" | b"MM")) {
            t.little = bytes.get(..2) == Some(b"II");
            if t.u16(2)? != 42 {
                return Err("unsupported Canon TIFF header".into());
            }
            t.ifd = t.u32(4)? as usize;
        }
        Ok(t)
    }
    fn u16(&self, p: usize) -> Result<u16> {
        let a = self
            .bytes
            .get(p..p.checked_add(2).ok_or("TIFF overflow")?)
            .ok_or("truncated Canon TIFF")?
            .try_into()
            .unwrap();
        Ok(if self.little {
            u16::from_le_bytes(a)
        } else {
            u16::from_be_bytes(a)
        })
    }
    fn u32(&self, p: usize) -> Result<u32> {
        let a = self
            .bytes
            .get(p..p.checked_add(4).ok_or("TIFF overflow")?)
            .ok_or("truncated Canon TIFF")?
            .try_into()
            .unwrap();
        Ok(if self.little {
            u32::from_le_bytes(a)
        } else {
            u32::from_be_bytes(a)
        })
    }
    fn field(&self, tag: u16) -> Result<Option<&'a [u8]>> {
        let count = self.u16(self.ifd)? as usize;
        if count > 4096 {
            return Err("too many Canon TIFF entries".into());
        }
        for i in 0..count {
            let p = self.ifd + 2 + i * 12;
            if self.u16(p)? != tag {
                continue;
            }
            let size = match self.u16(p + 2)? {
                1 | 2 | 7 => 1,
                3 => 2,
                4 | 9 => 4,
                5 | 10 => 8,
                _ => return Err("unsupported Canon TIFF field type".into()),
            };
            let n = (self.u32(p + 4)? as usize)
                .checked_mul(size)
                .ok_or("Canon TIFF size overflow")?;
            let start = if n <= 4 {
                p + 8
            } else {
                self.u32(p + 8)? as usize
            };
            return self
                .bytes
                .get(start..start.checked_add(n).ok_or("Canon TIFF offset overflow")?)
                .map(Some)
                .ok_or("Canon TIFF field escapes buffer".into());
        }
        Ok(None)
    }
    fn text(&self, tag: u16) -> Result<Option<String>> {
        Ok(self.field(tag)?.and_then(|b| {
            let s = String::from_utf8_lossy(b)
                .trim_matches('\0')
                .trim()
                .to_owned();
            (!s.is_empty()).then_some(s)
        }))
    }
    fn words(&self, tag: u16) -> Result<Option<Vec<u16>>> {
        Ok(self.field(tag)?.map(|b| {
            b.chunks_exact(2)
                .map(|v| {
                    if self.little {
                        u16::from_le_bytes([v[0], v[1]])
                    } else {
                        u16::from_be_bytes([v[0], v[1]])
                    }
                })
                .collect()
        }))
    }
}
pub struct Metadata {
    pub make: Option<String>,
    pub model: Option<String>,
    pub orientation: u16,
    pub wb: [f64; 3],
    pub black: [u16; 4],
    pub white: u16,
}
fn le32(b: &[u8], p: usize) -> Result<usize> {
    Ok(u32::from_le_bytes(b.get(p..p + 4).ok_or("short CTMD")?.try_into().unwrap()) as usize)
}
fn le16(b: &[u8], p: usize) -> Result<u16> {
    Ok(u16::from_le_bytes(
        b.get(p..p + 2).ok_or("short CTMD")?.try_into().unwrap(),
    ))
}
fn color_block(mut bytes: &[u8]) -> Result<Option<&[u8]>> {
    for _ in 0..512 {
        if bytes.is_empty() {
            return Ok(None);
        }
        let n = le32(bytes, 0)?;
        if n < 12 || n > bytes.len() {
            return Err("invalid CTMD record length".into());
        }
        if le16(bytes, 4)? == 8 {
            let mut blocks = &bytes[12..n];
            for _ in 0..1024 {
                if blocks.is_empty() {
                    return Ok(None);
                }
                let size = le32(blocks, 0)?;
                if size < 8 || size > blocks.len() {
                    return Err("invalid CTMD block length".into());
                }
                if le16(blocks, 4)? == 0x927c {
                    return Ok(Some(&blocks[8..size]));
                }
                blocks = &blocks[size..];
            }
            return Err("too many CTMD blocks".into());
        }
        bytes = &bytes[n..];
    }
    Err("too many CTMD records".into())
}
pub fn read(cmt1: &[u8], cmt3: &[u8], ctmd: &[u8]) -> Result<Metadata> {
    let capture = Tiff::new(cmt1)?;
    let color = Tiff::new(color_block(ctmd)?.unwrap_or(cmt3))?;
    let values = color
        .words(0x4001)?
        .ok_or("CR3 has no recorded ColorData")?;
    let version = *values.first().ok_or("empty ColorData")?;
    let (wb, black, white) = match version {
        16..=19 => (0x47, 0x149, 0x31d),
        32 | 33 => (0x55, 0x157, 0x32b),
        34 => (0x69, 0x16b, 0x281),
        48 => (0x69, 0x16b, 0x282),
        64..=66 => (0x69, 0x17f, 0x295),
        _ => return Err(format!("unsupported Canon ColorData version {version}")),
    };
    let wb = values
        .get(wb..wb + 4)
        .ok_or("short ColorData white balance")?;
    let green = (f64::from(wb[1]) + f64::from(wb[2])) / 2.0;
    if green <= 0.0 || wb.contains(&0) {
        return Err("invalid CR3 as-shot white balance".into());
    }
    let wb = [f64::from(wb[0]) / green, 1.0, f64::from(wb[3]) / green];
    let black: [u16; 4] = values
        .get(black..black + 4)
        .ok_or("short ColorData black levels")?
        .try_into()
        .unwrap();
    let white = *values.get(white).ok_or("short ColorData white level")?;
    if black.iter().any(|b| *b >= white) {
        return Err("invalid ColorData sensor levels".into());
    }
    let orientation = capture
        .words(0x112)?
        .and_then(|v| v.first().copied())
        .filter(|v| (1..=8).contains(v))
        .unwrap_or(1);
    Ok(Metadata {
        make: capture.text(0x10f)?,
        model: capture.text(0x110)?,
        orientation,
        wb,
        black,
        white,
    })
}
