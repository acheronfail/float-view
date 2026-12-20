use super::{VersionSuffix, WireVersion, compatibility, parse_observed_version};

/// One immutable audited catalogue entry.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct AuditedSchema {
    pub versions: &'static [&'static str],
    pub fingerprint: &'static str,
    profile: &'static str,
    pub wire_signature: u32,
}

/// Source-derived schema profiles and full identities retained for saved Tune families.
pub const AUDITED_SCHEMAS: &[AuditedSchema] = &[
    AuditedSchema {
        versions: &["1.0.0"],
        fingerprint: "324e7f5ef1ea1b2038478af7e6f43c91d63ec06a6caf2907c5b7e6c812382ad9",
        profile: "addd785aaeca74caee903a5ac9e1b147b2c71f55c0633b615176d299e5f5ee35",
        wire_signature: 4_090_797_430,
    },
    AuditedSchema {
        versions: &["1.0.1"],
        fingerprint: "887e7b03c03304a2f8455e71b369b89830e8d6446a73aa598ab067ac81944526",
        profile: "177271ccd731b1c7ad085d88bb32d31e6bed33e2e42aa1c28fa7020610f8da3a",
        wire_signature: 4_090_797_430,
    },
    AuditedSchema {
        versions: &["1.1.0", "1.1.1", "1.1.2"],
        fingerprint: "b5849e38371a65721bb48182048023d1c707012228554878ce263b1c49ee168f",
        profile: "9a931e9edb556bf77d0e449258b90991d49040c33eed9bb429897807aba45358",
        wire_signature: 15_843_867,
    },
    AuditedSchema {
        versions: &["1.2.0"],
        fingerprint: "2561e00a5b6694de0ac272bae077e06050cfc00cf4ba371bb1d5d9616e137f7e",
        profile: "77c539053d19b60c5cb55c60b2515d331704f458ddc805f0b7478f2e770f9681",
        wire_signature: 2_427_955_642,
    },
    AuditedSchema {
        versions: &["1.2.1"],
        fingerprint: "9b8979a36759810a7fa9c19d01534ed52ec9ed8ac4a2d3ab3aefc594ba3b93cc",
        profile: "a38ae1f5c24a6f135281cd6abce939bad88bb4ecde81af575835569441451474",
        wire_signature: 2_427_955_642,
    },
    AuditedSchema {
        versions: &["1.2.2"],
        fingerprint: "d7ca6a2c06ce5701858eebfaaf224e97e08a212d1dab60b664d268a90763eb39",
        profile: "1a784754797e5b27f0c34fa0c6f7ad6fdf10734e3603484b7df17012975e651b",
        wire_signature: 2_427_955_642,
    },
    AuditedSchema {
        versions: &["1.2.3", "1.2.4"],
        fingerprint: "fa40717969d1d86b429d7c78b59144b8387b4850be83a72fd3c7cf15ffecd01c",
        profile: "1a784754797e5b27f0c34fa0c6f7ad6fdf10734e3603484b7df17012975e651b",
        wire_signature: 2_427_955_642,
    },
    AuditedSchema {
        versions: &["1.3.0"],
        fingerprint: "62681208dc609eb19420c89df65105f018499aa9f5741f295f00d62ea5a1bceb",
        profile: "6088324d6b6d5bb413fbee8e2491267606a8569a6dd07c89d7ffcaed63386cab",
        wire_signature: 421_162_011,
    },
    AuditedSchema {
        versions: &["1.3.1-beta2", "1.3.1-beta3", "1.3.1"],
        fingerprint: "6bc6bfa433f8205519bc931723e39252aa71c9f538a0ed7c200d688486c63e73",
        profile: "8395e642dd9ed2f5edb95036534acb72b764ec350889ffd6beeb0454266f223b",
        wire_signature: 421_162_011,
    },
    AuditedSchema {
        versions: &["1.3.2-beta1", "1.3.2"],
        fingerprint: "c98860aaef742b9ce2cfde6a2317e80825f462cdd9f0bcc7c203050bf660c4c6",
        profile: "9267fe518ade0e3daaede5bb7c91926c7f6d792fc62bcd638f65647a368df7ab",
        wire_signature: 421_162_011,
    },
];

/// Distinguish an unfamiliar layout from a known profile reported by the wrong family.
pub fn known_schema_profile(profile: &str) -> bool {
    AUDITED_SCHEMAS.iter().any(|entry| entry.profile == profile)
}

/// The custom configuration signature shared by the source-audited 1.3 family.
pub fn supports_limited_configuration_writes(signature: u32) -> bool {
    signature == 421_162_011
}

/// Only the 1.x line from the upstream introduction of the IMU timeout alert
/// (9674df1, first tagged in 1.3.1-beta1) can qualify the limited write path.
/// An inactive alert mask alone cannot distinguish firmware without the bit.
pub fn supports_limited_configuration_safety(version: WireVersion) -> bool {
    version.major == 1
        && match (version.minor, version.patch) {
            (4.., Some(_)) | (3, Some(2..)) => true,
            (3, Some(1)) => {
                version.suffix == VersionSuffix::EMPTY
                    || version
                        .suffix
                        .as_str()
                        .strip_prefix("beta")
                        .is_some_and(|number| {
                            number.parse::<u8>().is_ok_and(|value| value > 0)
                                && !number.starts_with('0')
                        })
            }
            _ => false,
        }
}

/// Resolve ambiguous legacy identity and identify audited schemas.
pub fn audited_configuration_version<'a>(
    reported: &'a str,
    profile: &str,
    fingerprint: &str,
    signature: u32,
) -> Option<&'a str> {
    let observed = parse_observed_version(reported)?;
    compatibility(observed)?;
    AUDITED_SCHEMAS.iter().find_map(|entry| {
        if entry.wire_signature != signature {
            return None;
        }
        if reported == "1.0" {
            return (entry.fingerprint == fingerprint)
                .then(|| {
                    entry
                        .versions
                        .iter()
                        .copied()
                        .find(|version| version.starts_with("1.0."))
                })
                .flatten();
        }
        if entry.profile != profile {
            return None;
        }
        let verified = entry.versions.iter().any(|version| {
            parse_observed_version(version).is_some_and(|source| {
                observed.major == source.major && observed.minor == source.minor
            })
        });
        verified.then_some(reported)
    })
}

/// A validated runtime schema can be read for any concrete observed identity.
pub fn runtime_configuration_version(reported: &str) -> Option<&str> {
    (reported != "1.0" && parse_observed_version(reported).is_some()).then_some(reported)
}
