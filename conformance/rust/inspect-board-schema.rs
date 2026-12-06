//! Inspect a read-only BLE schema capture using the production parser and audit.
use float_view_refloat_compatibility::{
    audited_configuration_version, runtime_configuration_version,
    supports_limited_configuration_writes,
};
use float_view_refloat_configuration_codec::{
    MAX_COMPRESSED_BYTES, decode_schema_profile, decode_values,
};
use std::io::Read;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let path = args.next().ok_or("Expected schema capture path")?;
    let version = args.next().ok_or("Expected reported Refloat version")?;
    let values_path = args.next();
    if args.next().is_some() || version.len() > 128 {
        return Err("Invalid arguments".into());
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)?
        .take((MAX_COMPRESSED_BYTES + 1) as u64)
        .read_to_end(&mut bytes)?;
    let (schema, profile) = match decode_schema_profile(&bytes) {
        Ok(decoded) => decoded,
        Err(error) => {
            return Err(format!("Production schema parser rejected capture: {error:?}").into());
        }
    };
    println!(
        "fields={} wire_signature={} fingerprint={} profile={}",
        schema.fields.len(),
        schema.wire_signature,
        schema.fingerprint,
        profile
    );
    if let Some(path) = values_path {
        let values = decode_values(&std::fs::read(path)?, &schema)?;
        println!("decoded_values={}", values.len());
    }
    if let Some(version) = audited_configuration_version(
        &version,
        &profile,
        &schema.fingerprint,
        schema.wire_signature,
    ) {
        println!("audited_version={version}");
    } else if let Some(version) = runtime_configuration_version(&version) {
        println!("runtime_version={version}");
    } else {
        println!("unresolved_version={version}");
    }
    println!(
        "limited_write_family={}",
        supports_limited_configuration_writes(schema.wire_signature)
    );
    Ok(())
}
