fn main() {
    schema_references();
    println!("cargo:rerun-if-env-changed=FLOAT_VIEW_VERSION");
    let version = std::env::var("FLOAT_VIEW_VERSION")
        .ok()
        .filter(|s| {
            s.len() <= 96
                && s.starts_with('v')
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'+'))
        })
        .unwrap_or_else(|| "unknown".into());
    println!("cargo:rustc-env=FLOAT_VIEW_DIAGNOSTIC_VERSION={version}");
    println!("cargo:rerun-if-changed=../../../.git/HEAD");
    if let Ok(output) = std::process::Command::new("git")
        .args(["rev-parse", "--symbolic-full-name", "HEAD"])
        .output()
    {
        let reference = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        if reference.starts_with("refs/") {
            println!("cargo:rerun-if-changed=../../../.git/{reference}");
        }
    }
    let revision = std::process::Command::new("git")
        .args(["rev-parse", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_owned())
        .filter(|s| s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .unwrap_or_else(|| "unknown".into());
    println!("cargo:rustc-env=FLOAT_VIEW_BUILD_REVISION={revision}");
}

// Derive wire structure only. Keep compressed XML, descriptions and values out
// of the app and avoid decompression on the connection thread.
fn schema_references() {
    use std::{fmt::Write, fs, path::PathBuf};
    let dir = "../../fixtures/refloat-configuration/schemas";
    println!("cargo:rerun-if-changed={dir}");
    let mut paths: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    paths.sort();
    let mut output = String::from("&[\n");
    for path in paths {
        if path.extension().is_none_or(|ext| ext != "qcompress") {
            continue;
        }
        let schema =
            float_view_refloat_configuration_codec::decode_qt_compressed(&fs::read(path).unwrap())
                .unwrap();
        writeln!(output, "({:?}, &[", schema.fingerprint).unwrap();
        for field in schema.fields {
            writeln!(
                output,
                "{:?},",
                (
                    field.name,
                    field.field_type as u8,
                    field.wire_type.map(|t| t as u8),
                    field.scale.map(f64::to_bits)
                )
            )
            .unwrap();
        }
        output.push_str("]),\n");
    }
    output.push(']');
    fs::write(
        PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("schema_references.rs"),
        output,
    )
    .unwrap();
}
