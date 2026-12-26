use std::fs;
use std::path::{Path, PathBuf};

use float_view_refloat_configuration_codec::{
    ConfigurationError, ConfigurationValue, decode_qt_compressed, decode_values, encode_values,
};
use float_view_refloat_configuration_service::{
    AUDITED_SCHEMAS, Availability, BeginFacts, CacheEffect, ConfigurationService, FirmwareFacts,
    Generation, Operation, PendingOperation, RequestContext, RequestEffect, Response, Route,
    SchemaSource, ServiceError, Transition, ValueSource, ValuesCommand,
};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/refloat-configuration")
}

fn bytes(relative: &str) -> Vec<u8> {
    fs::read(root().join(relative)).expect("committed fixture")
}

// Expected shared test evidence, independent of runtime release admission.
fn fixture_version(version: &str) -> &str {
    match version {
        "1.2.4" => "1.2.3",
        "1.3.1-beta3" | "1.3.1" => "1.3.1-beta2",
        "1.3.2" => "1.3.2-beta1",
        other => other,
    }
}

fn facts(
    version: &str,
    route: Route,
    generation: Generation,
    cached_schema: Option<Vec<u8>>,
) -> BeginFacts {
    BeginFacts {
        route,
        generation,
        firmware: FirmwareFacts {
            major: 6,
            minor: 6,
            hardware_name: "THOR300".into(),
            custom_configuration_count: 1,
            hardware_configuration_crc: Some(123),
        },
        reported_version: version.into(),
        writable: true,
        defer_schema: false,
        limited: false,
        flywheel: false,
        cached_schema,
    }
}

fn load_current(version: &str, route: Route, generation: Generation) -> ConfigurationService {
    let mut service = ConfigurationService::new();
    let fixture = fixture_version(version);
    let schema_bytes = bytes(&format!("schemas/{fixture}.qcompress"));
    let values = if version == "1.3.2" {
        "1.3.1-beta2"
    } else {
        fixture
    };
    let first = service.begin(facts(version, route, generation, Some(schema_bytes)));
    let operation = match first.request {
        Some(RequestEffect::Values {
            route: effect_route,
            defaults: false,
            operation,
        }) => {
            assert_eq!(effect_route, route);
            operation
        }
        other => panic!("expected cache-backed current read, got {other:?}"),
    };
    service
        .accept(
            Response::Values {
                command: ValuesCommand::Current,
                index: 0,
                bytes: bytes(&format!("values/{values}-current.bin")),
            },
            RequestContext::Values {
                route,
                index: 0,
                defaults: false,
                operation,
            },
            generation,
        )
        .expect("current values");
    service
}

#[test]
fn every_catalogue_release_and_legacy_patch_is_admitted_from_exact_cache() {
    for version in AUDITED_SCHEMAS
        .iter()
        .flat_map(|entry| entry.versions.iter().copied())
    {
        let compressed = bytes(&format!("schemas/{}.qcompress", fixture_version(version)));
        let reported = if version.starts_with("1.0.") {
            "1.0"
        } else {
            version
        };

        let mut service = ConfigurationService::new();
        let transition = service.begin(facts(reported, Route(41), Generation(9), Some(compressed)));
        assert!(matches!(
            transition.request,
            Some(RequestEffect::Values {
                defaults: false,
                ..
            })
        ));
        assert_eq!(
            service
                .snapshot()
                .identity
                .expect("identity")
                .package_version,
            version
        );
        assert_eq!(service.snapshot().availability, Availability::Ready);
    }
}

#[test]
fn cache_miss_corruption_and_full_paging_emit_atomic_cache_decisions() {
    let compressed = bytes("schemas/1.2.3.qcompress");
    let mut corrupt = ConfigurationService::new();
    let transition = corrupt.begin(facts(
        "1.2.3",
        Route(7),
        Generation(1),
        Some(b"corrupt".to_vec()),
    ));
    assert!(matches!(transition.cache, Some(CacheEffect::Remove { .. })));
    assert_eq!(
        transition.request,
        Some(RequestEffect::SchemaChunk {
            route: Route(7),
            length: 400,
            offset: 0,
            operation: Operation(1)
        })
    );

    let mut service = ConfigurationService::new();
    let mut transition = service.begin(facts("1.2.3", Route(42), Generation(2), None));
    loop {
        let RequestEffect::SchemaChunk {
            route,
            length,
            offset,
            operation,
        } = transition.request.expect("schema request")
        else {
            panic!("expected schema page");
        };
        let end = (offset + length).min(compressed.len());
        transition = service
            .accept(
                Response::SchemaChunk {
                    index: 0,
                    total: compressed.len(),
                    offset,
                    bytes: compressed[offset..end].to_vec(),
                },
                RequestContext::Schema {
                    route,
                    index: 0,
                    offset,
                    operation,
                },
                Generation(2),
            )
            .expect("schema page");
        if end == compressed.len() {
            assert!(
                matches!(transition.cache, Some(CacheEffect::Store { ref bytes, .. }) if bytes == &compressed)
            );
            assert!(matches!(
                transition.request,
                Some(RequestEffect::Values {
                    route: Route(42),
                    defaults: false,
                    ..
                })
            ));
            break;
        }
        assert!(transition.cache.is_none());
    }
}

#[test]
fn stable_1_3_2_uses_revised_limits_despite_unchanged_signature() {
    let previous = load_current("1.3.1", Route(42), Generation(1));
    let current = load_current("1.3.2", Route(42), Generation(2));
    let old = previous.loaded_schema().unwrap();
    let new = current.loaded_schema().unwrap();
    assert_eq!(old.wire_signature, new.wire_signature);
    assert_ne!(old.fingerprint, new.fingerprint);
    for (name, limit) in [
        ("kp", 60.0),
        ("ki", 0.3),
        ("fault_adc_half_erpm", 5_000.0),
        ("tiltback_constant_erpm", 50_000.0),
        ("tiltback_variable_erpm", 50_000.0),
        ("turntilt_start_erpm", 10_000.0),
        ("turntilt_erpm_boost_end", 50_000.0),
        ("turntilt_yaw_aggregate", 180.0),
    ] {
        let field = new.fields.iter().find(|field| field.name == name).unwrap();
        assert_eq!(field.maximum, Some(limit), "{name}");
    }

    // Each edit fits the shared wire type but only one release's editor range.
    for (name, value, allowed, denied) in [("kp", 60.0, new, old), ("ki", 0.31, old, new)] {
        let mut draft = current.snapshot().current.unwrap().values;
        draft.iter_mut().find(|(key, _)| key == name).unwrap().1 =
            ConfigurationValue::Decimal(value);
        assert!(encode_values(&draft, allowed).is_ok(), "{name}");
        assert_eq!(
            encode_values(&draft, denied),
            Err(ConfigurationError::InvalidValue)
        );
    }
}

#[test]
fn rounded_write_is_verified_against_wire_values_instead_of_submitted_precision() {
    for version in ["1.2.4", "1.3.1", "1.3.2"] {
        let route = Route(42);
        let generation = Generation(9);
        let mut service = load_current(version, route, generation);
        let identity = service.snapshot().identity.unwrap();
        let current = service.snapshot().current.unwrap();
        let mut draft = current.values.clone();
        for (name, value) in &mut draft {
            if name == "kp2" {
                *value = ConfigurationValue::Decimal(1.091);
            } else if name == "meta.is_default" {
                *value = ConfigurationValue::Boolean(false);
            }
        }
        let write = service
            .request_write(
                &identity.package_version,
                &identity.fingerprint,
                identity.wire_signature,
                current.revision,
                &draft,
            )
            .unwrap();
        let Some(RequestEffect::Write {
            payload, operation, ..
        }) = write.request
        else {
            panic!("expected write");
        };
        let canonical = decode_values(&payload, service.loaded_schema().unwrap()).unwrap();
        assert_eq!(
            canonical.iter().find(|(name, _)| name == "kp2").unwrap().1,
            ConfigurationValue::Decimal(1.09)
        );
        service
            .accept(
                Response::WriteAcknowledgement,
                RequestContext::Write {
                    route,
                    index: 0,
                    operation,
                },
                generation,
            )
            .unwrap();
        service
            .accept(
                Response::Values {
                    command: ValuesCommand::Current,
                    index: 0,
                    bytes: payload,
                },
                RequestContext::Verification {
                    route,
                    index: 0,
                    operation,
                },
                generation,
            )
            .unwrap();
        assert_eq!(service.snapshot().current.unwrap().values, canonical);
    }
}

#[test]
fn selected_native_read_default_write_verify_and_conflict_transitions_match() {
    let route = Route(42);
    let generation = Generation(9);
    let mut service = load_current("1.2.3", route, generation);
    let first = service.snapshot();
    assert_eq!(first.current.as_ref().expect("current").revision, 1);
    assert_eq!(
        first.current.as_ref().expect("current").source,
        ValueSource::Current
    );
    assert!(first.writable);

    let read_default = service.request_values(true).expect("default request");
    let operation = match read_default.request.expect("request") {
        RequestEffect::Values {
            defaults: true,
            operation,
            ..
        } => operation,
        other => panic!("unexpected {other:?}"),
    };
    service
        .accept(
            Response::Values {
                command: ValuesCommand::Default,
                index: 0,
                bytes: bytes("values/1.2.3-default.bin"),
            },
            RequestContext::Values {
                route,
                index: 0,
                defaults: true,
                operation,
            },
            generation,
        )
        .expect("defaults");
    assert_eq!(service.snapshot().defaults.expect("defaults").revision, 2);

    let schema = service.loaded_schema().expect("schema");
    let draft = decode_values(&bytes("values/1.2.3-write.bin"), schema).expect("draft");
    let mut map_ordered_draft = draft.clone();
    map_ordered_draft.sort_by(|left, right| left.0.cmp(&right.0));
    let identity = service.snapshot().identity.expect("identity");
    let base = service.snapshot().current.expect("current").revision;
    assert_eq!(
        service.request_write(
            "wrong",
            &identity.fingerprint,
            identity.wire_signature,
            base,
            &draft
        ),
        Err(ServiceError::InvalidState)
    );
    let write = service
        .request_write(
            &identity.package_version,
            &identity.fingerprint,
            identity.wire_signature,
            base,
            &map_ordered_draft,
        )
        .expect("write");
    let operation = match write.request.expect("request") {
        RequestEffect::Write {
            payload, operation, ..
        } => {
            assert_eq!(payload, bytes("values/1.2.3-write.bin"));
            operation
        }
        other => panic!("unexpected {other:?}"),
    };
    assert_eq!(
        service
            .accept(
                Response::WriteAcknowledgement,
                RequestContext::Write {
                    route,
                    index: 0,
                    operation
                },
                generation,
            )
            .expect("ack"),
        Transition {
            request: Some(RequestEffect::Verification { route, operation }),
            cache: None
        }
    );
    service
        .accept(
            Response::Values {
                command: ValuesCommand::Current,
                index: 0,
                bytes: bytes("values/1.2.3-readback.bin"),
            },
            RequestContext::Verification {
                route,
                index: 0,
                operation,
            },
            generation,
        )
        .expect("normalized verification");
    assert_eq!(service.snapshot().current.expect("verified").revision, 3);

    let current = service.snapshot().current.expect("current");
    let write = service
        .request_write(
            &identity.package_version,
            &identity.fingerprint,
            identity.wire_signature,
            current.revision,
            &map_ordered_draft,
        )
        .expect("second write");
    let RequestEffect::Write { operation, .. } = write.request.expect("request") else {
        panic!("write")
    };
    service
        .accept(
            Response::WriteAcknowledgement,
            RequestContext::Write {
                route,
                index: 0,
                operation,
            },
            generation,
        )
        .expect("ack");
    assert_eq!(
        service.accept(
            Response::Values {
                command: ValuesCommand::Current,
                index: 0,
                bytes: bytes("values/1.2.3-current.bin")
            },
            RequestContext::Verification {
                route,
                index: 0,
                operation
            },
            generation,
        ),
        Err(ServiceError::Conflict)
    );
    assert_eq!(
        service
            .snapshot()
            .current
            .expect("authoritative mismatch")
            .revision,
        4
    );
}

#[test]
fn flywheel_fail_abort_and_reset_match_native_recovery() {
    let route = Route(0);
    let generation = Generation(3);
    let mut service = load_current("1.0.0", route, generation);
    assert_eq!(
        service.set_flywheel(true),
        Transition {
            request: None,
            cache: None
        }
    );
    assert!(!service.snapshot().writable);
    assert!(service.snapshot().current.is_none());
    assert_eq!(
        service.request_values(false),
        Err(ServiceError::InvalidState)
    );
    let transition = service.set_flywheel(false);
    let operation = match transition.request.expect("refresh") {
        RequestEffect::Values {
            defaults: false,
            operation,
            ..
        } => operation,
        other => panic!("unexpected {other:?}"),
    };
    service.request_failed(
        RequestContext::Values {
            route,
            index: 0,
            defaults: false,
            operation,
        },
        Generation(99),
    );
    assert_eq!(
        service.snapshot().pending,
        Some(PendingOperation::ReadCurrent)
    );
    service.abort_active_operation(generation);
    assert_eq!(service.snapshot().availability, Availability::Ready);
    assert!(service.snapshot().pending.is_none());

    let pending = service.request_values(true).expect("default");
    assert!(pending.request.is_some());
    service.reset();
    assert_eq!(service.snapshot().availability, Availability::Unavailable);
    assert!(service.snapshot().identity.is_none());
    assert!(service.snapshot().defaults.is_none());
}

#[test]
fn unaudited_schema_has_exact_read_only_identity_until_reset() {
    let route = Route(42);
    let generation = Generation(9);
    let source = bytes("schemas/1.2.3.qcompress");
    let expected = decode_qt_compressed(&source).unwrap();
    let mut service = ConfigurationService::new();
    let mut transition = service.begin(facts("1.3.0", route, generation, None));
    loop {
        let RequestEffect::SchemaChunk {
            length,
            offset,
            operation,
            ..
        } = transition.request.unwrap()
        else {
            panic!("schema request")
        };
        let end = (offset + length).min(source.len());
        transition = service
            .accept(
                Response::SchemaChunk {
                    index: 0,
                    total: source.len(),
                    offset,
                    bytes: source[offset..end].to_vec(),
                },
                RequestContext::Schema {
                    route,
                    index: 0,
                    offset,
                    operation,
                },
                generation,
            )
            .unwrap();
        if end == source.len() {
            assert!(matches!(
                transition.request,
                Some(RequestEffect::Values {
                    defaults: false,
                    ..
                })
            ));
            break;
        }
    }
    let snapshot = service.snapshot();
    let observed = snapshot.observed_schema.unwrap();
    assert_eq!(observed.fingerprint, expected.fingerprint);
    assert_eq!(observed.wire_signature, expected.wire_signature);
    assert_eq!(snapshot.identity.unwrap().package_version, "1.3.0");
    assert!(!service.write_protocol_supported());
    assert!(!snapshot.writable);
    assert!(snapshot.current.is_none());
    service.reset();
    assert!(service.snapshot().observed_schema.is_none());
}

#[test]
fn stable_minor_schema_admission_retains_observed_patch_and_reads_other_families() {
    for (version, fixture) in [
        ("1.0.255", "1.0.1"),
        ("1.1.255", "1.1.2"),
        ("1.2.255", "1.2.3"),
        ("1.3.2", "1.3.2-beta1"),
        ("1.3.255", "1.3.1-beta2"),
    ] {
        let compressed = bytes(&format!("schemas/{fixture}.qcompress"));
        let mut service = ConfigurationService::new();
        let first = service.begin(facts(
            "1.03.2",
            Route(42),
            Generation(2),
            Some(compressed.clone()),
        ));
        assert!(matches!(
            first.request,
            Some(RequestEffect::SchemaChunk { offset: 0, .. })
        ));
        for cached in [false, true] {
            let mut service = ConfigurationService::new();
            let mut transition = service.begin(facts(
                version,
                Route(42),
                Generation(2),
                cached.then(|| compressed.clone()),
            ));
            if !cached {
                loop {
                    let Some(RequestEffect::SchemaChunk {
                        route,
                        length,
                        offset,
                        operation,
                    }) = transition.request
                    else {
                        panic!("schema page")
                    };
                    let end = (offset + length).min(compressed.len());
                    transition = service
                        .accept(
                            Response::SchemaChunk {
                                index: 0,
                                total: compressed.len(),
                                offset,
                                bytes: compressed[offset..end].to_vec(),
                            },
                            RequestContext::Schema {
                                route,
                                index: 0,
                                offset,
                                operation,
                            },
                            Generation(2),
                        )
                        .unwrap();
                    if end == compressed.len() {
                        break;
                    }
                }
            }
            let snapshot = service.snapshot();
            assert_eq!(snapshot.availability, Availability::Ready);
            assert_eq!(snapshot.identity.unwrap().package_version, version);
            if let Some(CacheEffect::Store { identity, .. }) = transition.cache {
                assert_eq!(identity.package_version, version);
            }
        }
    }
    let mut service = ConfigurationService::new();
    let first = service.begin(facts(
        "1.3.2",
        Route(42),
        Generation(2),
        Some(bytes("schemas/1.2.3.qcompress")),
    ));
    assert!(matches!(
        first.request,
        Some(RequestEffect::Values {
            defaults: false,
            ..
        })
    ));
    assert_eq!(
        service.snapshot().identity.unwrap().package_version,
        "1.3.2"
    );
    assert!(!service.write_protocol_supported());
}

#[test]
fn reconnect_does_not_reuse_a_draft_revision_even_after_a_fresh_cache_hit() {
    let mut service = load_current("1.3.2", Route(42), Generation(1));
    let old = service.snapshot().current.unwrap();
    let transition = service.begin(facts(
        "1.3.2",
        Route(42),
        Generation(2),
        Some(bytes("schemas/1.3.2-beta1.qcompress")),
    ));
    assert!(!service.current_write_supported());
    let Some(RequestEffect::Values {
        route, operation, ..
    }) = transition.request
    else {
        panic!("read current")
    };
    let response = Response::Values {
        command: ValuesCommand::Current,
        index: 0,
        bytes: bytes("values/1.3.1-beta2-current.bin"),
    };
    let context = RequestContext::Values {
        route,
        index: 0,
        defaults: false,
        operation,
    };
    assert_eq!(
        service.accept(response.clone(), context, Generation(1)),
        Err(ServiceError::StaleResponse)
    );
    assert!(!service.current_write_supported());
    service.accept(response, context, Generation(2)).unwrap();
    assert!(service.current_write_supported());
    let id = service.snapshot().identity.unwrap();
    assert_eq!(
        service.request_write(
            &id.package_version,
            &id.fingerprint,
            id.wire_signature,
            old.revision,
            &old.values
        ),
        Err(ServiceError::InvalidState)
    );
}

fn probe(service: &mut ConfigurationService, version: &str) -> RequestContext {
    let mut start = facts(version, Route(42), Generation(3), None);
    start.defer_schema = true;
    let Some(RequestEffect::Values {
        route,
        defaults: false,
        operation,
    }) = service.begin(start).request
    else {
        panic!("expected one Live read for {version}");
    };
    RequestContext::Values {
        route,
        index: 0,
        defaults: false,
        operation,
    }
}

#[test]
fn live_reads_match_real_current_fixtures_without_admitting_an_editor() {
    let mut service = ConfigurationService::new();
    for version in AUDITED_SCHEMAS
        .iter()
        .flat_map(|entry| entry.versions.iter().copied())
    {
        let fixture = fixture_version(version);
        let source = if fixture == "1.3.2-beta1" {
            "1.3.1-beta2"
        } else {
            fixture
        };
        let reported = if version.starts_with("1.0.") {
            "1.0"
        } else {
            version
        };
        let context = probe(&mut service, reported);
        let schema = decode_qt_compressed(&bytes(&format!("schemas/{fixture}.qcompress"))).unwrap();
        let payload = bytes(&format!("values/{source}-current.bin"));
        let expected = decode_values(&payload, &schema).unwrap();
        let transition = service
            .accept(
                Response::Values {
                    command: ValuesCommand::Current,
                    index: 0,
                    bytes: payload,
                },
                context,
                Generation(3),
            )
            .unwrap();
        assert!(transition.request.is_none(), "{version}");
        let live = service.snapshot();
        assert_eq!(live.availability, Availability::Deferred);
        assert!(!live.writable && !live.tune_apply_supported);
        assert!(live.identity.is_none() && service.loaded_schema().is_none());
        assert!(service.request_values(false).is_err());
        assert_eq!(service.settled_current().unwrap().values, expected);
        assert_eq!(live.observation_version.unwrap().to_string(), reported);
        let xml = bytes(&format!("schemas/{fixture}.qcompress"));
        let mut transition = service.open().unwrap();
        for expected_offset in [0, xml.len() - 4] {
            let Some(RequestEffect::SchemaChunk {
                route,
                offset,
                length,
                operation,
            }) = transition.request
            else {
                panic!("probe for {version}")
            };
            assert_eq!((offset, length), (expected_offset, 4));
            assert!(service.snapshot().download_progress.is_none());
            transition = service
                .accept(
                    Response::SchemaChunk {
                        index: 0,
                        total: xml.len(),
                        offset,
                        bytes: xml[offset..offset + length].to_vec(),
                    },
                    RequestContext::Schema {
                        route,
                        index: 0,
                        offset,
                        operation,
                    },
                    Generation(3),
                )
                .unwrap();
            assert!(transition.cache.is_none());
        }
        let admitted = service.snapshot();
        assert_eq!(
            admitted.observed_schema.unwrap().source,
            SchemaSource::Bundle
        );
        assert_eq!(admitted.identity.unwrap().fingerprint, schema.fingerprint);
        assert!(admitted.current.is_none() && !admitted.writable);
        assert!(matches!(
            transition.request,
            Some(RequestEffect::Values {
                defaults: false,
                ..
            })
        ));
    }
}

#[test]
fn unknown_version_or_missing_live_evidence_defers_download_until_open() {
    let mut service = ConfigurationService::new();
    let valid = bytes("values/1.2.3-current.bin");
    for payload in [
        vec![],
        valid[..valid.len() - 1].to_vec(),
        bytes("values/1.0.0-current.bin"),
    ] {
        let context = probe(&mut service, "1.2.3");
        let transition = service
            .accept(
                Response::Values {
                    command: ValuesCommand::Current,
                    index: 0,
                    bytes: payload,
                },
                context,
                Generation(3),
            )
            .unwrap();
        assert!(transition.request.is_none());
        assert_eq!(service.snapshot().availability, Availability::Deferred);
        assert!(matches!(
            service.open().unwrap().request,
            Some(RequestEffect::SchemaChunk { offset: 0, .. })
        ));
        assert!(service.settled_current().is_none());
    }
    let context = probe(&mut service, "1.2.3");
    assert!(service.request_failed(context, Generation(2)).is_none());
    assert!(
        service
            .request_failed(context, Generation(3))
            .unwrap()
            .request
            .is_none()
    );
    assert_eq!(service.snapshot().availability, Availability::Deferred);
    assert!(service.request_failed(context, Generation(3)).is_none());
    let mut start = facts("1.4.0", Route(42), Generation(4), None);
    start.defer_schema = true;
    assert!(service.begin(start).request.is_none());
    assert_eq!(service.snapshot().availability, Availability::Deferred);
    assert!(matches!(
        service.open().unwrap().request,
        Some(RequestEffect::SchemaChunk { offset: 0, .. })
    ));
}

#[test]
fn retry_open_keeps_live_observations_until_mode_or_generation_changes() {
    let mut service = ConfigurationService::new();
    let context = probe(&mut service, "1.2.3");
    service
        .accept(
            Response::Values {
                command: ValuesCommand::Current,
                index: 0,
                bytes: bytes("values/1.2.3-current.bin"),
            },
            context,
            Generation(3),
        )
        .unwrap();
    let Some(RequestEffect::SchemaChunk {
        route,
        operation,
        offset,
        ..
    }) = service.open().unwrap().request
    else {
        panic!("schema")
    };
    let page = RequestContext::Schema {
        route,
        operation,
        offset,
        index: 0,
    };
    assert!(service.open().is_err());
    assert!(service.request_failed(page, Generation(3)).is_none());
    assert!(service.settled_current().is_some());
    service.set_flywheel(true);
    assert!(service.settled_current().is_none());
    assert!(matches!(
        service.set_flywheel(false).request,
        Some(RequestEffect::Values { .. })
    ));
    service.set_flywheel(true);
    assert!(matches!(
        service.open().unwrap().request,
        Some(RequestEffect::SchemaChunk { offset: 0, .. })
    ));
    service.reset();
    assert!(service.observation_schema().is_none());
    assert!(service.open().is_err());
    assert!(service.request_failed(page, Generation(3)).is_none());
}

#[test]
fn probe_mismatches_use_sequential_pages_and_progress_is_operation_scoped() {
    for mismatch in [0, 1] {
        let mut service = ConfigurationService::new();
        let ctx = probe(&mut service, "1.2.1");
        service
            .accept(
                Response::Values {
                    command: ValuesCommand::Current,
                    index: 0,
                    bytes: bytes("values/1.2.1-current.bin"),
                },
                ctx,
                Generation(3),
            )
            .unwrap();
        let xml = bytes("schemas/1.2.1.qcompress");
        let mut next = service.open().unwrap();
        for i in 0..=2 {
            let Some(RequestEffect::SchemaChunk {
                route,
                offset,
                length,
                operation,
            }) = next.request
            else {
                panic!("expected schema read")
            };
            let mut part = xml[offset..offset + length].to_vec();
            if i == mismatch {
                part[3] ^= 1;
            }
            let context = RequestContext::Schema {
                route,
                index: 0,
                offset,
                operation,
            };
            let reply = Response::SchemaChunk {
                index: 0,
                total: xml.len(),
                offset,
                bytes: part,
            };
            if i == 1 {
                assert_eq!(
                    service.accept(reply.clone(), context, Generation(4)),
                    Err(ServiceError::StaleResponse)
                );
                assert_eq!(
                    service.accept(
                        Response::SchemaChunk {
                            index: 0,
                            total: xml.len() + 1,
                            offset,
                            bytes: vec![0; 4]
                        },
                        context,
                        Generation(3)
                    ),
                    Err(ServiceError::StaleResponse)
                );
                assert!(!service.snapshot().writable);
            }
            if i == 2 {
                assert_eq!((offset, length), (0, 400));
            }
            next = service.accept(reply, context, Generation(3)).unwrap();
            assert_eq!(
                service.snapshot().download_progress,
                (i == 2).then_some((400, xml.len()))
            );
        }
        service.abort_active_operation(Generation(3));
        assert_eq!(service.snapshot().availability, Availability::Deferred);
        assert_eq!(service.snapshot().download_progress, None);
        assert!(matches!(
            service.open().unwrap().request,
            Some(RequestEffect::SchemaChunk {
                offset: 0,
                length: 4,
                ..
            })
        ));
        service.reset();
        assert_eq!(service.snapshot().download_progress, None);
    }
}

#[test]
fn refresh_observation_never_falls_back_to_xml_or_reuses_a_failed_read() {
    let mut service = ConfigurationService::new();
    let initial = probe(&mut service, "1.2.3");
    let current = || Response::Values {
        command: ValuesCommand::Current,
        index: 0,
        bytes: bytes("values/1.2.3-current.bin"),
    };
    service.accept(current(), initial, Generation(3)).unwrap();
    let previous = service.settled_current().unwrap().revision;
    for valid in [false, true] {
        let Some(RequestEffect::Values {
            route,
            defaults: false,
            operation,
        }) = service.refresh_observation().unwrap().request
        else {
            panic!("expected current only")
        };
        assert_eq!(route, Route(42));
        assert!(service.refresh_observation().is_err());
        let context = RequestContext::Values {
            route,
            index: 0,
            defaults: false,
            operation,
        };
        assert!(service.accept(current(), initial, Generation(3)).is_err());
        let response = if valid {
            current()
        } else {
            Response::Values {
                command: ValuesCommand::Current,
                index: 0,
                bytes: vec![],
            }
        };
        let transition = service.accept(response, context, Generation(3)).unwrap();
        assert!(transition.request.is_none());
        assert_eq!(service.snapshot().availability, Availability::Deferred);
        assert!(service.snapshot().identity.is_none());
        assert_eq!(service.settled_current().is_some(), valid);
    }
    assert!(service.settled_current().unwrap().revision > previous);
    service.set_flywheel(true);
    assert!(service.refresh_observation().is_err());
    let mut unknown = facts("1.4.0", Route(42), Generation(4), None);
    unknown.defer_schema = true;
    service.begin(unknown);
    assert!(service.refresh_observation().is_err());
}
