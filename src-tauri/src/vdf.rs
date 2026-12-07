#[derive(Debug, PartialEq)]
pub enum Value {
    Str(String),
    Int(u64),
    Obj(Vec<(String, Value)>),
}

impl Value {
    pub fn get(&self, key: &str) -> Option<&Value> {
        match self {
            Value::Obj(entries) => entries.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(_, v)| v),
            _ => None,
        }
    }

    pub fn entries(&self) -> &[(String, Value)] {
        match self {
            Value::Obj(entries) => entries,
            _ => &[],
        }
    }

    pub fn text(&self, key: &str) -> Option<&str> {
        match self.get(key)? {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }

    pub fn number(&self, key: &str) -> Option<u64> {
        match self.get(key)? {
            Value::Int(n) => Some(*n),
            Value::Str(s) => s.parse().ok(),
            Value::Obj(_) => None,
        }
    }
}

pub fn parse_text(input: &str) -> Result<Value, String> {
    let mut tokens = Tokens { rest: input };
    let root = object(&mut tokens, true)?;
    Ok(Value::Obj(root))
}

struct Tokens<'a> {
    rest: &'a str,
}

enum Token {
    Str(String),
    Open,
    Close,
}

impl Tokens<'_> {
    fn next(&mut self) -> Result<Option<Token>, String> {
        loop {
            self.rest = self.rest.trim_start();
            if let Some(after) = self.rest.strip_prefix("//") {
                self.rest = after.split_once('\n').map_or("", |(_, tail)| tail);
            } else {
                break;
            }
        }
        let mut chars = self.rest.chars();
        match chars.next() {
            None => Ok(None),
            Some('{') => {
                self.rest = chars.as_str();
                Ok(Some(Token::Open))
            }
            Some('}') => {
                self.rest = chars.as_str();
                Ok(Some(Token::Close))
            }
            Some('"') => {
                let mut out = String::new();
                loop {
                    match chars.next() {
                        None => return Err("unterminated string".into()),
                        Some('"') => break,
                        Some('\\') => out.push(match chars.next() {
                            Some('n') => '\n',
                            Some('t') => '\t',
                            Some(other) => other,
                            None => return Err("unterminated string".into()),
                        }),
                        Some(c) => out.push(c),
                    }
                }
                self.rest = chars.as_str();
                Ok(Some(Token::Str(out)))
            }
            Some(c) => Err(format!("unexpected {c:?}")),
        }
    }
}

fn object(tokens: &mut Tokens, top: bool) -> Result<Vec<(String, Value)>, String> {
    let mut entries = Vec::new();
    loop {
        let key = match tokens.next()? {
            None if top => return Ok(entries),
            None => return Err("missing closing brace".into()),
            Some(Token::Close) if !top => return Ok(entries),
            Some(Token::Str(key)) => key,
            Some(_) => return Err("expected a key".into()),
        };
        let value = match tokens.next()? {
            Some(Token::Str(s)) => Value::Str(s),
            Some(Token::Open) => Value::Obj(object(tokens, false)?),
            _ => return Err(format!("no value for {key:?}")),
        };
        entries.push((key, value));
    }
}

const OBJECT: u8 = 0;
const STRING: u8 = 1;
const INT32: u8 = 2;
const UINT64: u8 = 7;
const END: u8 = 8;

pub fn parse_binary(bytes: &[u8]) -> Result<Value, String> {
    let mut cursor = Cursor { bytes, at: 0 };
    let root = binary_object(&mut cursor, true)?;
    Ok(Value::Obj(root))
}

struct Cursor<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Cursor<'_> {
    fn byte(&mut self) -> Option<u8> {
        let b = *self.bytes.get(self.at)?;
        self.at += 1;
        Some(b)
    }

    fn take(&mut self, n: usize) -> Result<&[u8], String> {
        let slice = self.bytes.get(self.at..self.at + n).ok_or("truncated value")?;
        self.at += n;
        Ok(slice)
    }

    fn string(&mut self) -> Result<String, String> {
        let tail = &self.bytes[self.at..];
        let len = tail.iter().position(|&b| b == 0).ok_or("unterminated string")?;
        self.at += len + 1;
        Ok(String::from_utf8_lossy(&tail[..len]).into_owned())
    }
}

fn binary_object(cursor: &mut Cursor, top: bool) -> Result<Vec<(String, Value)>, String> {
    let mut entries = Vec::new();
    loop {
        let kind = match cursor.byte() {
            None if top => return Ok(entries),
            None => return Err("missing end marker".into()),
            Some(END) => return Ok(entries),
            Some(kind) => kind,
        };
        let key = cursor.string()?;
        let value = match kind {
            OBJECT => Value::Obj(binary_object(cursor, false)?),
            STRING => Value::Str(cursor.string()?),
            INT32 => Value::Int(u64::from(u32::from_le_bytes(cursor.take(4)?.try_into().expect("4 bytes")))),
            UINT64 => Value::Int(u64::from_le_bytes(cursor.take(8)?.try_into().expect("8 bytes"))),
            other => return Err(format!("unsupported value type {other}")),
        };
        entries.push((key, value));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_nested_text_with_comments_and_escapes() {
        let doc = "\"libraryfolders\"\n{\n\t// comment\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"/mnt/games\\\\steam\"\n\t\t\"apps\" { \"220\" \"1\" }\n\t}\n}\n";
        let root = parse_text(doc).unwrap();
        let folder = root.get("libraryfolders").unwrap().get("0").unwrap();
        assert_eq!(folder.text("path"), Some("/mnt/games\\steam"));
        assert_eq!(folder.get("apps").unwrap().number("220"), Some(1));
    }

    #[test]
    fn lookups_ignore_key_case() {
        let root = parse_text("\"AppState\" { \"AppID\" \"42\" }").unwrap();
        assert_eq!(root.get("appstate").unwrap().number("appid"), Some(42));
    }

    #[test]
    fn rejects_broken_text() {
        for bad in ["\"a\" {", "\"a\"", "{", "\"a\" \"b", "bare"] {
            assert!(parse_text(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn parses_binary_objects_strings_and_ints() {
        let mut doc = vec![OBJECT];
        doc.extend(b"shortcuts\0");
        doc.push(OBJECT);
        doc.extend(b"0\0");
        doc.push(STRING);
        doc.extend(b"AppName\0Heroic\0");
        doc.push(INT32);
        doc.extend(b"appid\0");
        doc.extend(0xDEAD_BEEFu32.to_le_bytes());
        doc.push(UINT64);
        doc.extend(b"big\0");
        doc.extend(u64::MAX.to_le_bytes());
        doc.extend([END, END, END]);
        let root = parse_binary(&doc).unwrap();
        let entry = root.get("shortcuts").unwrap().get("0").unwrap();
        assert_eq!(entry.text("appname"), Some("Heroic"));
        assert_eq!(entry.number("appid"), Some(0xDEAD_BEEF));
        assert_eq!(entry.number("big"), Some(u64::MAX));
    }

    #[test]
    fn rejects_truncated_binary() {
        for bad in [&b"\x00shortcuts\0"[..], b"\x02appid\0\x01\x02", b"\x01name\0unterminated", b"\x09x\0"] {
            assert!(parse_binary(bad).is_err(), "{bad:?}");
        }
    }
}
