use crate::photo_export::PhotoFormat;
use serde::Deserialize;
use std::fmt::Write as _;

const XMP_NAMESPACE: &[u8] = b"http://ns.adobe.com/xap/1.0/\0";
const XMP_KEYWORD: &str = "XML:com.adobe.xmp";

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ExportMetadata {
    artist: Option<String>,
    copyright: Option<String>,
    description: Option<String>,
    credit: Option<String>,
    creator_contact_info: Option<ExportContactInfo>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportContactInfo {
    city: Option<String>,
    country: Option<String>,
    address: Option<String>,
    postal_code: Option<String>,
    phone: Option<String>,
    email: Option<String>,
    website: Option<String>,
}

impl ExportMetadata {
    fn is_empty(&self) -> bool {
        self.artist.is_none()
            && self.copyright.is_none()
            && self.description.is_none()
            && self.credit.is_none()
            && self
                .creator_contact_info
                .as_ref()
                .map_or(true, ExportContactInfo::is_empty)
    }

    fn xmp(&self) -> Option<String> {
        if self.is_empty() {
            return None;
        }
        let mut xml = String::from(
            "<x:xmpmeta xmlns:x=\"adobe:ns:meta/\">\
             <rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\
             <rdf:Description rdf:about=\"\" \
               xmlns:dc=\"http://purl.org/dc/elements/1.1/\" \
               xmlns:xmpRights=\"http://ns.adobe.com/xap/1.0/rights/\" \
               xmlns:photoshop=\"http://ns.adobe.com/photoshop/1.0/\" \
               xmlns:iptc=\"http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/\">",
        );
        if let Some(value) = clean(&self.artist) {
            push_sequence(&mut xml, "dc:creator", &value);
        }
        if let Some(value) = clean(&self.copyright) {
            push_localized(&mut xml, "dc:rights", &value);
            let _ = write!(xml, "<xmpRights:Marked>True</xmpRights:Marked>");
        }
        if let Some(value) = clean(&self.description) {
            push_localized(&mut xml, "dc:description", &value);
        }
        if let Some(value) = clean(&self.credit) {
            let _ = write!(
                xml,
                "<photoshop:Credit>{}</photoshop:Credit>",
                escape_xml(&value)
            );
        }
        if let Some(contact) = self.creator_contact_info.as_ref().filter(|c| !c.is_empty()) {
            xml.push_str("<iptc:CreatorContactInfo rdf:parseType=\"Resource\">");
            push_text(&mut xml, "iptc:CiAdrExtadr", &contact.address);
            push_text(&mut xml, "iptc:CiAdrCity", &contact.city);
            push_text(&mut xml, "iptc:CiAdrPcode", &contact.postal_code);
            push_text(&mut xml, "iptc:CiAdrCtry", &contact.country);
            push_text(&mut xml, "iptc:CiEmailWork", &contact.email);
            push_text(&mut xml, "iptc:CiTelWork", &contact.phone);
            push_text(&mut xml, "iptc:CiUrlWork", &contact.website);
            xml.push_str("</iptc:CreatorContactInfo>");
        }
        xml.push_str("</rdf:Description></rdf:RDF></x:xmpmeta>");
        Some(xml)
    }
}

impl ExportContactInfo {
    fn is_empty(&self) -> bool {
        self.city.is_none()
            && self.country.is_none()
            && self.address.is_none()
            && self.postal_code.is_none()
            && self.phone.is_none()
            && self.email.is_none()
            && self.website.is_none()
    }
}

fn clean(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn push_text(xml: &mut String, tag: &str, value: &Option<String>) {
    if let Some(value) = clean(value) {
        let _ = write!(xml, "<{tag}>{}</{tag}>", escape_xml(&value));
    }
}

fn push_sequence(xml: &mut String, tag: &str, value: &str) {
    let _ = write!(
        xml,
        "<{tag}><rdf:Seq><rdf:li>{}</rdf:li></rdf:Seq></{tag}>",
        escape_xml(value)
    );
}

fn push_localized(xml: &mut String, tag: &str, value: &str) {
    let _ = write!(
        xml,
        "<{tag}><rdf:Alt><rdf:li xml:lang=\"x-default\">{}</rdf:li></rdf:Alt></{tag}>",
        escape_xml(value)
    );
}

fn escape_xml(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    for character in value
        .chars()
        .filter(|character| matches!(*character, '\t' | '\n' | '\r') || *character >= ' ')
    {
        match character {
            '&' => output.push_str("&amp;"),
            '<' => output.push_str("&lt;"),
            '>' => output.push_str("&gt;"),
            '"' => output.push_str("&quot;"),
            '\'' => output.push_str("&apos;"),
            _ => output.push(character),
        }
    }
    output
}

pub(crate) fn embed(
    bytes: Vec<u8>,
    format: PhotoFormat,
    metadata: &ExportMetadata,
) -> Result<Vec<u8>, String> {
    let Some(xmp) = metadata.xmp() else {
        return Ok(bytes);
    };
    match format {
        PhotoFormat::Png => embed_png(bytes, xmp.as_bytes()),
        PhotoFormat::Jpeg => embed_jpeg(bytes, xmp.as_bytes()),
    }
}

fn embed_jpeg(bytes: Vec<u8>, xmp: &[u8]) -> Result<Vec<u8>, String> {
    if !bytes.starts_with(&[0xff, 0xd8]) {
        return Err("JPEG 导出数据无效".into());
    }
    let payload = XMP_NAMESPACE
        .len()
        .checked_add(xmp.len())
        .ok_or("元数据过大")?;
    let segment_length = payload.checked_add(2).ok_or("元数据过大")?;
    if segment_length > u16::MAX as usize {
        return Err("版权和联系信息元数据过大".into());
    }
    let mut output = Vec::with_capacity(bytes.len() + 4 + payload);
    output.extend_from_slice(&bytes[..2]);
    output.extend_from_slice(&[0xff, 0xe1]);
    output.extend_from_slice(&(segment_length as u16).to_be_bytes());
    output.extend_from_slice(XMP_NAMESPACE);
    output.extend_from_slice(xmp);
    output.extend_from_slice(&bytes[2..]);
    Ok(output)
}

fn embed_png(bytes: Vec<u8>, xmp: &[u8]) -> Result<Vec<u8>, String> {
    const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
    if !bytes.starts_with(SIGNATURE) {
        return Err("PNG 导出数据无效".into());
    }
    let mut offset = SIGNATURE.len();
    let mut iend = None;
    while offset + 12 <= bytes.len() {
        let length = u32::from_be_bytes(
            bytes[offset..offset + 4]
                .try_into()
                .map_err(|_| "PNG 数据无效")?,
        ) as usize;
        let end = offset
            .checked_add(12)
            .and_then(|value| value.checked_add(length))
            .ok_or("PNG 数据无效")?;
        if end > bytes.len() {
            return Err("PNG 数据无效".into());
        }
        if &bytes[offset + 4..offset + 8] == b"IEND" {
            iend = Some(offset);
            break;
        }
        offset = end;
    }
    let iend = iend.ok_or("PNG 数据缺少 IEND")?;
    let mut data = Vec::with_capacity(XMP_KEYWORD.len() + 5 + xmp.len());
    data.extend_from_slice(XMP_KEYWORD.as_bytes());
    data.extend_from_slice(&[0, 0, 0, 0, 0]);
    data.extend_from_slice(xmp);
    let mut chunk = Vec::with_capacity(data.len() + 12);
    chunk.extend_from_slice(&(data.len() as u32).to_be_bytes());
    chunk.extend_from_slice(b"iTXt");
    chunk.extend_from_slice(&data);
    let mut crc = crc32fast::Hasher::new();
    crc.update(b"iTXt");
    crc.update(&data);
    chunk.extend_from_slice(&crc.finalize().to_be_bytes());

    let mut output = Vec::with_capacity(bytes.len() + chunk.len());
    output.extend_from_slice(&bytes[..iend]);
    output.extend_from_slice(&chunk);
    output.extend_from_slice(&bytes[iend..]);
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageEncoder;

    fn metadata() -> ExportMetadata {
        ExportMetadata {
            artist: Some("Jane & John".into()),
            copyright: Some("Copyright Jane".into()),
            description: Some("A test photo".into()),
            credit: Some("Jane Studio".into()),
            creator_contact_info: Some(ExportContactInfo {
                email: Some("jane@example.com".into()),
                website: Some("https://example.com".into()),
                ..Default::default()
            }),
        }
    }

    #[test]
    fn embeds_copyright_and_contact_info_in_jpeg() {
        let mut jpeg = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 92)
            .write_image(&[255, 0, 0], 1, 1, image::ExtendedColorType::Rgb8)
            .unwrap();
        let output = embed(jpeg, PhotoFormat::Jpeg, &metadata()).unwrap();
        assert!(image::load_from_memory(&output).is_ok());
        let text = String::from_utf8_lossy(&output);
        assert!(output.starts_with(&[0xff, 0xd8, 0xff, 0xe1]));
        assert!(text.contains("http://ns.adobe.com/xap/1.0/"));
        assert!(text.contains("Jane &amp; John"));
        assert!(text.contains("Copyright Jane"));
        assert!(text.contains("jane@example.com"));
    }

    #[test]
    fn embeds_copyright_and_contact_info_in_png() {
        let mut png = Vec::new();
        image::codecs::png::PngEncoder::new(&mut png)
            .write_image(&[255, 0, 0, 255], 1, 1, image::ExtendedColorType::Rgba8)
            .unwrap();
        let output = embed(png, PhotoFormat::Png, &metadata()).unwrap();
        assert!(image::load_from_memory(&output).is_ok());
        let text = String::from_utf8_lossy(&output);
        assert!(text.contains(XMP_KEYWORD));
        assert!(text.contains("https://example.com"));
    }
}
