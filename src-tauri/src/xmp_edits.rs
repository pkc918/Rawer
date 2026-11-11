//! Rawer-owned structured RDF property. Unrelated XMP bytes are never reserialized.
use crate::photo_edits::PhotoEditDocument;
use quick_xml::{
    events::{BytesStart, Event},
    name::ResolveResult,
    reader::NsReader,
};
use serde_json::{Map, Number, Value};
use std::ops::Range;

pub(crate) const RAWER_NS: &str = "https://rawer.app/ns/edits/1.0/";
const RDF_NS: &str = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const META_NS: &str = "adobe:ns:meta/";
const MAX_DEPTH: usize = 96;
pub(crate) const MAX_BYTES: usize = 64 * 1024 * 1024;

#[derive(Debug)]
struct Node {
    ns: String,
    name: String,
    qualified: String,
    attributes: Vec<(String, String, String)>,
    children: Vec<Node>,
    text: String,
    range: Range<usize>,
    closing: usize,
    empty: bool,
}
impl Node {
    fn is(&self, ns: &str, name: &str) -> bool {
        self.ns == ns && self.name == name
    }
    fn attr(&self, ns: &str, name: &str) -> Option<&str> {
        self.attributes
            .iter()
            .find(|(n, k, _)| n == ns && k == name)
            .map(|(_, _, v)| v.as_str())
    }
}
fn namespace(value: ResolveResult<'_>) -> Result<String, String> {
    match value {
        ResolveResult::Bound(ns) => Ok(ns.as_ref().to_owned()),
        ResolveResult::Unbound => Ok(String::new()),
        ResolveResult::Unknown(prefix) => Err(format!("XMP 使用了未声明的命名空间：{prefix}")),
    }
}
fn node(
    reader: &NsReader<&[u8]>,
    element: &BytesStart<'_>,
    start: usize,
    end: usize,
    empty: bool,
) -> Result<Node, String> {
    let (ns, local) = reader.resolver().resolve_element(element.name());
    let mut attributes = Vec::new();
    for attribute in element.attributes() {
        let attribute = attribute.map_err(|e| e.to_string())?;
        if attribute.key.as_ref() == "xmlns" || attribute.key.as_ref().starts_with("xmlns:") {
            continue;
        }
        let (ns, local) = reader.resolver().resolve_attribute(attribute.key);
        let ns = namespace(ns)?;
        if attributes
            .iter()
            .any(|(n, k, _)| n == &ns && k == local.as_ref())
        {
            return Err("XMP 包含重复属性".into());
        }
        attributes.push((
            ns,
            local.as_ref().to_owned(),
            attribute
                .normalized_value(quick_xml::XmlVersion::Implicit1_0)
                .map_err(|e| e.to_string())?
                .into_owned(),
        ));
    }
    Ok(Node {
        ns: namespace(ns)?,
        name: local.as_ref().to_owned(),
        qualified: element.name().as_ref().to_owned(),
        attributes,
        children: Vec::new(),
        text: String::new(),
        range: start..end,
        closing: end,
        empty,
    })
}
fn xml_char(c: char) -> bool {
    matches!(c, '\t' | '\r' | '\n') || c >= ' ' && c != '\u{fffe}' && c != '\u{ffff}'
}
fn parse(xml: &str) -> Result<Node, String> {
    if xml.len() > MAX_BYTES || !xml.chars().all(xml_char) {
        return Err("XMP 文件过大或含有无效字符".into());
    }
    let mut reader = NsReader::from_str(xml);
    reader.config_mut().check_comments = true;
    let mut stack: Vec<Node> = Vec::new();
    let mut roots = Vec::new();
    let mut count = 0;
    loop {
        let start = reader.buffer_position() as usize;
        let event = reader
            .read_event()
            .map_err(|e| format!("XMP XML 无法解析：{e}"))?;
        let end = reader.buffer_position() as usize;
        match event {
            Event::Start(ref element) | Event::Empty(ref element) => {
                count += 1;
                if stack.len() >= MAX_DEPTH || count > 1_000_000 {
                    return Err("XMP 结构过深或过大".into());
                }
                let empty = matches!(event, Event::Empty(_));
                let value = node(&reader, element, start, end, empty)?;
                if empty {
                    if let Some(parent) = stack.last_mut() {
                        parent.children.push(value);
                    } else {
                        roots.push(value);
                    }
                } else {
                    stack.push(value);
                }
            }
            Event::End(_) => {
                let mut value = stack.pop().ok_or("XMP 结束标签不匹配")?;
                value.range.end = end;
                value.closing = start;
                if let Some(parent) = stack.last_mut() {
                    parent.children.push(value);
                } else {
                    roots.push(value);
                }
            }
            Event::Text(value) => {
                let text = value.xml10_content();
                if let Some(parent) = stack.last_mut() {
                    parent.text.push_str(&text);
                } else if !text.trim().is_empty() {
                    return Err("XMP 根节点外含有文本".into());
                }
            }
            Event::CData(value) => {
                let parent = stack.last_mut().ok_or("XMP 根节点外含有 CDATA")?;
                parent.text.push_str(&value.xml10_content());
            }
            Event::GeneralRef(value) => {
                let parent = stack.last_mut().ok_or("XMP 根节点外含有实体")?;
                let escaped = format!("&{};", value.as_ref());
                parent
                    .text
                    .push_str(&quick_xml::escape::unescape(&escaped).map_err(|e| e.to_string())?);
            }
            Event::DocType(_) => return Err("XMP 不支持 DTD 或外部实体".into()),
            Event::Eof => break,
            _ => {}
        }
    }
    if !stack.is_empty() || roots.len() != 1 {
        return Err("XMP 必须包含一个完整根节点".into());
    }
    Ok(roots.remove(0))
}
fn rdf(root: &Node) -> Result<&Node, String> {
    if root.is(RDF_NS, "RDF") {
        return Ok(root);
    }
    if root.is(META_NS, "xmpmeta") && root.children.len() == 1 && root.children[0].is(RDF_NS, "RDF")
    {
        return Ok(&root.children[0]);
    }
    Err("XMP 缺少 RDF 根节点".into())
}
fn owned(rdf: &Node) -> Result<Option<&Node>, String> {
    let mut found = None;
    for description in &rdf.children {
        if !description.is(RDF_NS, "Description") {
            return Err("XMP 包含不支持的 RDF 主体".into());
        }
        if !description.attr(RDF_NS, "about").unwrap_or("").is_empty() {
            continue;
        }
        if description.attr(RAWER_NS, "Edits").is_some() {
            return Err("Rawer XMP 调色字段不能是文本属性".into());
        }
        for child in &description.children {
            if child.is(RAWER_NS, "Edits") {
                if found.is_some() {
                    return Err("XMP 包含重复的 Rawer 调色记录".into());
                }
                found = Some(child);
            }
        }
    }
    Ok(found)
}
fn scalar(kind: &str, text: &str) -> Result<Value, String> {
    match kind {
        "string" => Ok(Value::String(text.into())),
        "null" if text.is_empty() => Ok(Value::Null),
        "boolean" => match text {
            "true" | "True" | "1" => Ok(Value::Bool(true)),
            "false" | "False" | "0" => Ok(Value::Bool(false)),
            _ => Err("无效的 XMP 布尔值".into()),
        },
        "number" => {
            let number = if text.contains(['.', 'e', 'E']) {
                Number::from_f64(text.parse::<f64>().map_err(|e| e.to_string())?)
                    .ok_or("XMP 数字必须有限")?
            } else if let Ok(value) = text.parse::<i64>() {
                Number::from(value)
            } else {
                Number::from(text.parse::<u64>().map_err(|e| e.to_string())?)
            };
            Ok(Value::Number(number))
        }
        _ => Err("无效的 Rawer XMP 数据类型".into()),
    }
}
fn decode(value: &Node) -> Result<Value, String> {
    if let Some(text) = value.attr(RDF_NS, "value") {
        if !value.children.is_empty() || !value.text.trim().is_empty() {
            return Err("XMP 简单值包含多余内容".into());
        }
        return scalar(value.attr(RAWER_NS, "kind").ok_or("XMP 值缺少类型")?, text);
    }
    let inner = if value.children.len() == 1 && value.children[0].is(RDF_NS, "Description") {
        &value.children[0]
    } else {
        value
    };
    // XMP tools may expand compact qualifiers to the canonical rdf:value form.
    if let Some(text) = inner.children.iter().find(|node| node.is(RDF_NS, "value")) {
        let kind = inner
            .children
            .iter()
            .find(|node| node.is(RAWER_NS, "kind"))
            .ok_or("XMP 值缺少类型限定符")?;
        if inner.children.len() != 2 || !text.children.is_empty() || !kind.children.is_empty() {
            return Err("XMP 值包含未知限定符".into());
        }
        return scalar(&kind.text, &text.text);
    }
    if !value.text.trim().is_empty() || !inner.text.trim().is_empty() {
        return Err("XMP 结构包含意外文本".into());
    }
    if inner.children.len() == 1 && inner.children[0].is(RDF_NS, "Seq") {
        let sequence = &inner.children[0];
        if !sequence.text.trim().is_empty() {
            return Err("XMP 数组包含意外文本".into());
        }
        return sequence
            .children
            .iter()
            .map(|item| {
                if !item.is(RDF_NS, "li") {
                    return Err("XMP 数组项无效".into());
                }
                decode(item)
            })
            .collect::<Result<Vec<_>, _>>()
            .map(Value::Array);
    }
    if !std::ptr::eq(inner, value) || value.attr(RDF_NS, "parseType") == Some("Resource") {
        let mut object = Map::new();
        for field in &inner.children {
            if field.ns != RAWER_NS || object.contains_key(&field.name) {
                return Err("XMP 结构包含未知或重复字段".into());
            }
            object.insert(field.name.clone(), decode(field)?);
        }
        return Ok(Value::Object(object));
    }
    Err("XMP 调色数据结构无效".into())
}
fn valid_name(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}
fn escaped(text: &str) -> Result<String, String> {
    if !text.chars().all(xml_char) {
        return Err("照片参数包含无效的 XML 字符".into());
    }
    Ok(quick_xml::escape::escape(text)
        .replace('\n', "&#10;")
        .replace('\r', "&#13;")
        .replace('\t', "&#9;"))
}
fn encode(name: &str, value: &Value, depth: usize, output: &mut String) -> Result<(), String> {
    if depth >= MAX_DEPTH {
        return Err("照片参数结构过深".into());
    }
    let indent = "  ".repeat(depth);
    match value {
        Value::Object(fields) => {
            output.push_str(&format!("{indent}<{name} rdf:parseType=\"Resource\">\n"));
            for (key, value) in fields {
                if !valid_name(key) {
                    return Err("照片参数字段不是有效的 XML 名称".into());
                }
                encode(&format!("rawer:{key}"), value, depth + 1, output)?;
            }
            output.push_str(&format!("{indent}</{name}>\n"));
        }
        Value::Array(items) => {
            output.push_str(&format!("{indent}<{name}><rdf:Seq>\n"));
            for item in items {
                encode("rdf:li", item, depth + 1, output)?;
            }
            output.push_str(&format!("{indent}</rdf:Seq></{name}>\n"));
        }
        _ => {
            let (kind, text) = match value {
                Value::Null => ("null", String::new()),
                Value::String(text) => ("string", text.clone()),
                Value::Number(number) => ("number", number.to_string()),
                Value::Bool(value) => ("boolean", value.to_string()),
                _ => unreachable!(),
            };
            output.push_str(&format!(
                "{indent}<{name} rdf:value=\"{}\" rawer:kind=\"{kind}\"/>\n",
                escaped(&text)?
            ));
        }
    }
    Ok(())
}
fn property(document: &PhotoEditDocument) -> Result<String, String> {
    let mut value = String::new();
    encode(
        "rawer:Edits",
        &serde_json::to_value(document).map_err(|e| e.to_string())?,
        0,
        &mut value,
    )?;
    Ok(value.trim_end_matches('\n').replacen(
        "<rawer:Edits ",
        &format!("<rawer:Edits xmlns:rawer=\"{RAWER_NS}\" xmlns:rdf=\"{RDF_NS}\" "),
        1,
    ))
}

pub(crate) fn read(xml: &str) -> Result<Option<PhotoEditDocument>, String> {
    let root = parse(xml)?;
    owned(rdf(&root)?)?
        .map(|value| {
            serde_json::from_value(decode(value)?).map_err(|e| format!("XMP 调色记录无法解析：{e}"))
        })
        .transpose()
}
fn insert(xml: &str, parent: &Node, value: &str) -> String {
    if parent.empty {
        let opening = &xml[parent.range.start..parent.range.end - 2];
        format!(
            "{}{}>\n{value}\n</{}>{}",
            &xml[..parent.range.start],
            opening,
            parent.qualified,
            &xml[parent.range.end..]
        )
    } else {
        format!(
            "{}\n{value}\n{}",
            &xml[..parent.closing],
            &xml[parent.closing..]
        )
    }
}
pub(crate) fn update(
    existing: Option<&str>,
    document: &PhotoEditDocument,
) -> Result<String, String> {
    let property = property(document)?;
    let xml = if let Some(xml) = existing {
        let root = parse(xml)?;
        let rdf = rdf(&root)?;
        if let Some(previous) = owned(rdf)? {
            format!(
                "{}{}{}",
                &xml[..previous.range.start],
                property,
                &xml[previous.range.end..]
            )
        } else if let Some(description) = rdf
            .children
            .iter()
            .find(|node| node.attr(RDF_NS, "about").unwrap_or("").is_empty())
        {
            insert(xml, description, &property)
        } else {
            insert(
                xml,
                rdf,
                &format!(
                    "<rdf:Description xmlns:rdf=\"{RDF_NS}\" rdf:about=\"\">\n{property}\n</rdf:Description>"
                ),
            )
        }
    } else {
        format!(
            "<?xpacket begin=\"\u{feff}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>\n<x:xmpmeta xmlns:x=\"{META_NS}\">\n<rdf:RDF xmlns:rdf=\"{RDF_NS}\">\n<rdf:Description rdf:about=\"\">\n{property}\n</rdf:Description>\n</rdf:RDF>\n</x:xmpmeta>\n<?xpacket end=\"w\"?>\n"
        )
    };
    if xml.len() > MAX_BYTES {
        return Err("XMP 文件过大".into());
    }
    // Validate our output before replacing any file, including splices into foreign packets.
    if read(&xml)?.as_ref() != Some(document) {
        return Err("XMP 写入校验失败".into());
    }
    Ok(xml)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> PhotoEditDocument {
        PhotoEditDocument {
            version: 1,
            editor_state: serde_json::json!({
                "schemaVersion": 2,
                "source": { "assetKey": "相片 & < > \" '\n\t\r", "initialized": true,
                    "rawParameters": {"bitDepth": null, "cameraCalibrations": [[[0.12345678901234567, -0.0], [1.0, 0.0]]]} },
                "defaults": {"color": {"temperature": null, "tint": null}},
                "values": {"light": {"exposure": 0.7}, "color": {"whiteBalance": "as-shot", "temperature": null},
                    "mixer": {"enabled": false, "orange": {"saturation": -45}},
                    "curves": {"rgb": [{"x": 0, "y": 12}, {"x": 255, "y": 255}]},
                    "lensBlur": {"strokes": [{"mode": "focus", "points": [{"x": 0.4, "y": 0.6}]}], "depthMap": {"values": [0.0, 1.0]}},
                    "emptyObject": {}, "emptyArray": [], "emptyString": "", "falseBoolean": false,
                    "maximumInteger": u64::MAX }
            }),
        }
    }
    #[test]
    fn structured_xmp_round_trips_types_nested_arrays_points_and_unicode_losslessly() {
        let document = fixture();
        let xml = update(None, &document).unwrap();
        assert!(xml.contains("<rawer:light rdf:parseType=\"Resource\">"));
        assert!(xml.contains("<rdf:Seq>"));
        assert!(!xml.contains("{\""));
        assert_eq!(read(&xml).unwrap(), Some(document.clone()));
        assert_eq!(
            read(&format!("\u{feff}{xml}")).unwrap(),
            Some(document.clone())
        );
        let renamed = xml
            .replace("xmlns:rawer=", "xmlns:mine=")
            .replace("rawer:", "mine:")
            .replace("xmlns:rdf=", "xmlns:r=")
            .replace("rdf:", "r:");
        assert_eq!(read(&renamed).unwrap(), Some(document));
    }
    #[test]
    fn preserves_adobe_fields_unknown_namespaces_comments_and_packet_wrappers() {
        let untouched = r#"<dc:subject><r:Bag><r:li>猫 &amp; 山</r:li></r:Bag></dc:subject><!-- keep this exactly -->
<other:Future other:mode='a'><other:Payload><![CDATA[<unknown>]]></other:Payload></other:Future>"#;
        let xml = format!(
            r#"<?xpacket begin="﻿" id="original-id"?>
<x:xmpmeta xmlns:x="{META_NS}"><r:RDF xmlns:r="{RDF_NS}" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" xmlns:other="urn:unknown/">
<r:Description r:about="" crs:Exposure2012='+1.20'>{untouched}</r:Description>
</r:RDF></x:xmpmeta><?xpacket end="w"?>"#
        );
        assert!(read(&xml).unwrap().is_none());
        let first = update(Some(&xml), &fixture()).unwrap();
        let mut next = fixture();
        next.editor_state["values"]["light"]["exposure"] = serde_json::json!(-1.3);
        let second = update(Some(&first), &next).unwrap();
        assert!(second.contains(untouched));
        assert!(second.contains("crs:Exposure2012='+1.20'"));
        assert!(second.contains("id=\"original-id\""));
        assert_eq!(second.matches("<rawer:Edits ").count(), 1);
        assert_eq!(read(&second).unwrap(), Some(next));
        assert_eq!(
            update(Some(&second), &fixture()).unwrap(),
            first,
            "Repeated edits must not accumulate packet whitespace"
        );
    }
    #[test]
    fn supports_empty_rdf_and_description_nodes_and_canonical_qualifiers() {
        for xml in [
            format!(r#"<r:RDF xmlns:r="{RDF_NS}"/>"#),
            format!(r#"<r:RDF xmlns:r="{RDF_NS}"><r:Description r:about=""/></r:RDF>"#),
        ] {
            assert_eq!(
                read(&update(Some(&xml), &fixture()).unwrap()).unwrap(),
                Some(fixture())
            );
        }
        let compact = update(None, &fixture()).unwrap();
        let canonical = compact.replace(r#"<rawer:exposure rdf:value="0.7" rawer:kind="number"/>"#,
            r#"<rawer:exposure rdf:parseType="Resource"><rdf:value>0.7</rdf:value><rawer:kind>number</rawer:kind></rawer:exposure>"#);
        assert_ne!(canonical, compact);
        assert_eq!(read(&canonical).unwrap(), Some(fixture()));
    }
    #[test]
    fn rejects_malformed_ambiguous_or_unsafe_xml_without_rewriting_it() {
        for xml in [
            "<broken>",
            "<a/><b/>",
            "<r:RDF/>",
            "<!DOCTYPE a [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><a>&x;</a>",
        ] {
            assert!(update(Some(xml), &fixture()).is_err());
        }
        let xml = update(None, &fixture()).unwrap();
        let duplicated = xml.replace(
            "</rdf:Description>",
            &format!("{}</rdf:Description>", property(&fixture()).unwrap()),
        );
        assert!(read(&duplicated).is_err());
        let mismatched = xml.replace("</rawer:source>", "</rawer:other>");
        assert!(read(&mismatched).is_err());
        let mut bad = fixture();
        bad.editor_state["invalid field"] = serde_json::json!(1);
        assert!(update(None, &bad).is_err());
    }
}
