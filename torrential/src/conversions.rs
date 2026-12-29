use crate::proto::version::version_response::Manifest;

fn fixed_length<T, const N: usize>(v: Vec<T>) -> [T; N] {
    v.try_into()
        .unwrap_or_else(|v: Vec<T>| panic!("Expected a Vec of length {} but it was {}", N, v.len()))
}

pub fn convert_protobuf_manifest(source: Manifest) -> droplet_rs::manifest::Manifest {
    droplet_rs::manifest::Manifest {
        version: source.version,
        chunks: source
            .chunks
            .into_iter()
            .map(|(id, chunk_data)| {
                (
                    id,
                    droplet_rs::manifest::ChunkData {
                        files: chunk_data
                            .files
                            .into_iter()
                            .map(|file_entry| droplet_rs::manifest::FileEntry {
                                filename: file_entry.filename,
                                start: file_entry.start,
                                length: file_entry.length,
                                permissions: file_entry.permissions,
                            })
                            .collect(),
                        checksum: chunk_data.checksum,
                        iv: fixed_length(chunk_data.iv),
                    },
                )
            })
            .collect(),
        size: source.size,
        key: fixed_length(source.key),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proto::version::version_response::manifest::{ChunkData, chunk_data::FileEntry};
    use std::collections::HashMap;

    #[test]
    fn fixed_length_correct_size() {
        let v: Vec<u8> = vec![1, 2, 3, 4];
        let arr: [u8; 4] = fixed_length(v);
        assert_eq!(arr, [1, 2, 3, 4]);
    }

    #[test]
    fn fixed_length_16_bytes() {
        let v: Vec<u8> = (0..16).collect();
        let arr: [u8; 16] = fixed_length(v);
        assert_eq!(arr.len(), 16);
        assert_eq!(arr[0], 0);
        assert_eq!(arr[15], 15);
    }

    #[test]
    #[should_panic(expected = "Expected a Vec of length 4 but it was 3")]
    fn fixed_length_too_short_panics() {
        let v: Vec<u8> = vec![1, 2, 3];
        let _: [u8; 4] = fixed_length(v);
    }

    #[test]
    #[should_panic(expected = "Expected a Vec of length 2 but it was 5")]
    fn fixed_length_too_long_panics() {
        let v: Vec<u8> = vec![1, 2, 3, 4, 5];
        let _: [u8; 2] = fixed_length(v);
    }

    #[test]
    fn fixed_length_empty_vec_for_zero_array() {
        let v: Vec<u8> = vec![];
        let arr: [u8; 0] = fixed_length(v);
        assert_eq!(arr.len(), 0);
    }

    #[test]
    fn fixed_length_strings() {
        let v: Vec<String> = vec!["a".to_string(), "b".to_string()];
        let arr: [String; 2] = fixed_length(v);
        assert_eq!(arr[0], "a");
        assert_eq!(arr[1], "b");
    }

    #[test]
    fn convert_protobuf_manifest_empty() {
        let source = Manifest {
            version: "1.0.0".to_string(),
            chunks: HashMap::new(),
            size: 0,
            key: vec![0u8; 16],
            special_fields: protobuf::SpecialFields::new(),
        };
        let result = convert_protobuf_manifest(source);
        assert_eq!(result.version, "1.0.0");
        assert_eq!(result.size, 0);
        assert!(result.chunks.is_empty());
        assert_eq!(result.key, [0u8; 16]);
    }

    #[test]
    fn convert_protobuf_manifest_with_chunks() {
        let mut chunks = HashMap::new();
        chunks.insert(
            "chunk-1".to_string(),
            ChunkData {
                files: vec![
                    FileEntry {
                        filename: "file1.txt".to_string(),
                        start: 0,
                        length: 100,
                        permissions: 0o644,
                        special_fields: protobuf::SpecialFields::new(),
                    },
                    FileEntry {
                        filename: "file2.txt".to_string(),
                        start: 100,
                        length: 200,
                        permissions: 0o755,
                        special_fields: protobuf::SpecialFields::new(),
                    },
                ],
                checksum: "abc123".to_string(),
                iv: vec![1u8; 16],
                special_fields: protobuf::SpecialFields::new(),
            },
        );

        let source = Manifest {
            version: "2.0.0".to_string(),
            chunks,
            size: 300,
            key: vec![42u8; 16],
            special_fields: protobuf::SpecialFields::new(),
        };

        let result = convert_protobuf_manifest(source);
        assert_eq!(result.version, "2.0.0");
        assert_eq!(result.size, 300);
        assert_eq!(result.key, [42u8; 16]);
        assert_eq!(result.chunks.len(), 1);

        let chunk = result.chunks.get("chunk-1").unwrap();
        assert_eq!(chunk.checksum, "abc123");
        assert_eq!(chunk.iv, [1u8; 16]);
        assert_eq!(chunk.files.len(), 2);
        assert_eq!(chunk.files[0].filename, "file1.txt");
        assert_eq!(chunk.files[0].start, 0);
        assert_eq!(chunk.files[0].length, 100);
        assert_eq!(chunk.files[0].permissions, 0o644);
        assert_eq!(chunk.files[1].filename, "file2.txt");
        assert_eq!(chunk.files[1].start, 100);
        assert_eq!(chunk.files[1].length, 200);
        assert_eq!(chunk.files[1].permissions, 0o755);
    }

    #[test]
    fn convert_protobuf_manifest_multiple_chunks() {
        let mut chunks = HashMap::new();
        for i in 0..3 {
            chunks.insert(
                format!("chunk-{}", i),
                ChunkData {
                    files: vec![],
                    checksum: format!("checksum-{}", i),
                    iv: vec![i as u8; 16],
                    special_fields: protobuf::SpecialFields::new(),
                },
            );
        }

        let source = Manifest {
            version: "3.0.0".to_string(),
            chunks,
            size: 1000,
            key: vec![7u8; 16],
            special_fields: protobuf::SpecialFields::new(),
        };

        let result = convert_protobuf_manifest(source);
        assert_eq!(result.chunks.len(), 3);
        for i in 0..3 {
            let chunk = result.chunks.get(&format!("chunk-{}", i)).unwrap();
            assert_eq!(chunk.checksum, format!("checksum-{}", i));
            assert_eq!(chunk.iv, [i as u8; 16]);
        }
    }

    #[test]
    #[should_panic(expected = "Expected a Vec of length 16")]
    fn convert_protobuf_manifest_wrong_key_length_panics() {
        let source = Manifest {
            version: "1.0.0".to_string(),
            chunks: HashMap::new(),
            size: 0,
            key: vec![0u8; 8], // Wrong length - should be 16
            special_fields: protobuf::SpecialFields::new(),
        };
        let _ = convert_protobuf_manifest(source);
    }

    #[test]
    #[should_panic(expected = "Expected a Vec of length 16")]
    fn convert_protobuf_manifest_wrong_iv_length_panics() {
        let mut chunks = HashMap::new();
        chunks.insert(
            "chunk-1".to_string(),
            ChunkData {
                files: vec![],
                checksum: "abc".to_string(),
                iv: vec![0u8; 8], // Wrong length - should be 16
                special_fields: protobuf::SpecialFields::new(),
            },
        );

        let source = Manifest {
            version: "1.0.0".to_string(),
            chunks,
            size: 0,
            key: vec![0u8; 16],
            special_fields: protobuf::SpecialFields::new(),
        };
        let _ = convert_protobuf_manifest(source);
    }

    #[test]
    fn convert_protobuf_manifest_preserves_file_order() {
        let mut chunks = HashMap::new();
        chunks.insert(
            "chunk-1".to_string(),
            ChunkData {
                files: vec![
                    FileEntry {
                        filename: "a.txt".to_string(),
                        start: 0,
                        length: 10,
                        permissions: 0o644,
                        special_fields: protobuf::SpecialFields::new(),
                    },
                    FileEntry {
                        filename: "b.txt".to_string(),
                        start: 10,
                        length: 20,
                        permissions: 0o644,
                        special_fields: protobuf::SpecialFields::new(),
                    },
                    FileEntry {
                        filename: "c.txt".to_string(),
                        start: 30,
                        length: 30,
                        permissions: 0o644,
                        special_fields: protobuf::SpecialFields::new(),
                    },
                ],
                checksum: "checksum".to_string(),
                iv: vec![0u8; 16],
                special_fields: protobuf::SpecialFields::new(),
            },
        );

        let source = Manifest {
            version: "1.0.0".to_string(),
            chunks,
            size: 60,
            key: vec![0u8; 16],
            special_fields: protobuf::SpecialFields::new(),
        };

        let result = convert_protobuf_manifest(source);
        let chunk = result.chunks.get("chunk-1").unwrap();
        assert_eq!(chunk.files.len(), 3);
        assert_eq!(chunk.files[0].filename, "a.txt");
        assert_eq!(chunk.files[1].filename, "b.txt");
        assert_eq!(chunk.files[2].filename, "c.txt");
    }
}
